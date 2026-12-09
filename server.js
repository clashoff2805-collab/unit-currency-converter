const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const RATES_FILE = path.join(__dirname, 'data', 'rates.json');

// MIME-типи для коректної роздачі статичних файлів клієнтської частини
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

/**
 * Завантажує локальний довідник курсів валют із data/rates.json
 */
function loadRatesData() {
  const raw = fs.readFileSync(RATES_FILE, 'utf-8');
  return JSON.parse(raw);
}

/**
 * Допоміжна функція для відправки JSON-відповіді з потрібним статус-кодом
 */
function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(payload));
}

/**
 * Роздача статичних файлів з папки public/
 */
function serveStaticFile(reqPath, res) {
  const safePath = reqPath === '/' ? '/index.html' : reqPath;
  const fullPath = path.normalize(path.join(PUBLIC_DIR, safePath));

  // Захист від виходу за межі папки public (directory traversal)
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: 'Доступ заборонено' });
    return;
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        sendJson(res, 404, { error: 'Файл не знайдено' });
      } else {
        sendJson(res, 500, { error: 'Внутрішня помилка сервера' });
      }
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  });
}

// ==========================================
// Практична №14 (Варіант 6): HTTP-сервер Node.js
// ==========================================
const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = reqUrl.pathname;

  // Ендпоінт API: GET /api/rates або GET /api/rates?from=USD&to=UAH(&amount=100)
  if (pathname === '/api/rates' && req.method === 'GET') {
    let data;
    try {
      data = loadRatesData();
    } catch (err) {
      sendJson(res, 500, { error: 'Не вдалося прочитати локальні дані курсів' });
      return;
    }

    const fromParam = reqUrl.searchParams.get('from');
    const toParam = reqUrl.searchParams.get('to');
    const amountParam = reqUrl.searchParams.get('amount');

    // Якщо query-параметри from/to не передані — повертаємо весь об'єкт курсів
    if (!fromParam && !toParam) {
      sendJson(res, 200, data);
      return;
    }

    // Якщо передано лише один із параметрів from або to — повертаємо 400
    if (!fromParam || !toParam) {
      sendJson(res, 400, { error: 'Необхідно вказати обидва параметри: from та to' });
      return;
    }

    const allRates = { [data.base]: 1, ...data.rates };
    const fromCode = fromParam.trim().toUpperCase();
    const toCode = toParam.trim().toUpperCase();

    if (!allRates[fromCode] || !allRates[toCode]) {
      sendJson(res, 404, {
        error: `Валюту не знайдено (${!allRates[fromCode] ? fromCode : toCode})`
      });
      return;
    }

    const amount = amountParam !== null ? Number(amountParam) : 1;
    if (!Number.isFinite(amount) || amount <= 0) {
      sendJson(res, 400, { error: 'Параметр amount має бути додатним числом' });
      return;
    }

    const rate = allRates[toCode] / allRates[fromCode];
    const result = Number((amount * rate).toFixed(2));

    sendJson(res, 200, {
      from: fromCode,
      to: toCode,
      amount,
      rate: Number(rate.toFixed(4)),
      result,
      date: data.date
    });
    return;
  }

  // Будь-який інший маршрут /api/* — повертаємо 404 JSON замість зависання чи 200
  if (pathname.startsWith('/api/')) {
    sendJson(res, 404, { error: 'API-маршрут не знайдено' });
    return;
  }

  // Роздача статичних файлів (index.html, css/style.css, js/app.js)
  if (req.method === 'GET') {
    serveStaticFile(pathname, res);
    return;
  }

  sendJson(res, 405, { error: 'Метод не підтримується' });
});

server.listen(PORT, () => {
  console.log(`Сервер запущено на http://localhost:${PORT}`);
});
