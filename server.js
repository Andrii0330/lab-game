const http = require('http');
const fs = require('fs');
const path = require('path');

const {
  GameError,
  FileLogger,
  FileSaveManager,
  RandomDice,
  Warrior,
  Mage,
  Rogue,
  Archer,
  Arena
} = require('./game');

const PORT = 3000;

// Впроваджуємо залежності (Composition Root на сервері)
const logger = new FileLogger();
const dice = new RandomDice();
const storage = new FileSaveManager(undefined, logger);

let currentArena = null;

function createHeroByClass(name, classType) {
  switch (classType) {
    case 'warrior': return new Warrior(name, dice, logger);
    case 'mage': return new Mage(name, dice, logger);
    case 'rogue': return new Rogue(name, dice, logger);
    case 'archer': return new Archer(name, dice, logger);
    default: throw new GameError("Невідомий клас героя!");
  }
}

// Допоміжна функція для читання тіла JSON-запиту від клієнта
//Обмін даними у форматі JSON
function parseRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(new GameError("Некоректний формат JSON у запиті"));
      }
    });
  });
}
//HTTP-сервер та маршрутизація
//HTTP статус-коди
const server = http.createServer(async (req, res) => {
  // 1. Віддаємо клієнту HTML-сторінку при відкритті http://localhost:3000
  if (req.method === 'GET' && req.url === '/') {
    const htmlPath = path.join(__dirname, 'index.html');
    fs.readFile(htmlPath, 'utf8', (err, html) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Помилка завантаження index.html');
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    });
    return;
  }

  // Налаштовуємо заголовки для API-відповідей у форматі JSON
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  try {
    // 2. GET /api/history — отримання історії боїв із файлу
    if (req.method === 'GET' && req.url === '/api/history') {
      const history = storage.readHistory();
      res.writeHead(200);
      return res.end(JSON.stringify({ history }));
    }

    // 3. POST /api/start — створення персонажів і старт нового бою
    if (req.method === 'POST' && req.url === '/api/start') {
      const data = await parseRequestBody(req);
      const p1 = createHeroByClass(data.p1Name, data.p1Class);
      const p2 = createHeroByClass(data.p2Name, data.p2Class);

      currentArena = new Arena(p1, p2, logger, storage);

      res.writeHead(200);
      return res.end(JSON.stringify({
        state: currentArena.getState(),
        history: storage.readHistory()
      }));
    }

    // 4. POST /api/action — виконання ходу гравця на сервері
    if (req.method === 'POST' && req.url === '/api/action') {
      if (!currentArena) {
        throw new GameError("Бій ще не розпочато! Спочатку створіть героїв.");
      }

      const data = await parseRequestBody(req);
      const result = currentArena.performAction(data.action);

      res.writeHead(200);
      return res.end(JSON.stringify({
        ...result,
        history: storage.readHistory()
      }));
    }

    // Якщо маршрут не знайдено
    res.writeHead(404);
    res.end(JSON.stringify({ error: 'Маршрут не знайдено' }));

  } catch (err) {
    // Обробка всіх ігрових та системних помилок і відправка їх клієнту
    logger.error(`HTTP Помилка [${req.url}]: ${err.message}`);
    const statusCode = err instanceof GameError ? 400 : 500;
    res.writeHead(statusCode);
    res.end(JSON.stringify({ error: err.message }));
  }
});

server.listen(PORT, () => {
  console.log(`\n🚀 Веб-сервер RPG Арени запущено!`);
  console.log(`👉 Відкрий у браузері: http://localhost:${PORT}\n`);
});