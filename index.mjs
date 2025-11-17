import TelegramBot from 'node-telegram-bot-api';
import fetch from 'node-fetch';
import * as math from 'mathjs';
import dotenv from 'dotenv';

dotenv.config(); // загружаем .env
const token = process.env.TELEGRAM_TOKEN;

if (!token) {
  console.error('ERROR: TELEGRAM_TOKEN не задан в .env');
  process.exit(1);
}

// API открытых курсов валют
const OPEN_RATE_API_BASE = 'https://open.er-api.com/v6/latest';

const bot = new TelegramBot(token, { polling: true });

//Меню

bot.setMyCommands([
  { command: 'start', description: 'Запуск бота' },
  { command: 'help', description: 'Справочник пользователя' },
  { command: 'currencies', description: 'Список валют' }
]);

// REGEX для конвертации 

const currencyRegex =
  /^\s*([\d.,]+)\s*([A-Za-z]{3})\s*(?:to|in|->)\s*([A-Za-z]{3})\s*$/i;

// Для /start и /help

function sendStart(chatId) {
  const text =
    'Привет! Я — умный конвертер валют и калькулятор.\n\n' +
    '💱 *Конвертация валют*\n' +
    'Пример: `100 USD to EUR`\n\n' +
    '🧮 *Калькулятор*\n' +
    'Пример: `(15 + 7) * 2`\n\n' +
    'Выбери кнопку или введи свой запрос.';

  bot.sendMessage(chatId, text, {
    parse_mode: 'Markdown',
    reply_markup: {
      keyboard: [
        [{ text: 'Список валют' }],
        [{ text: '/start' }, { text: '/help' }]
      ],
      resize_keyboard: true
    }
  });
}

function sendHelp(chatId) {
  const text =
    '📝 *Как пользоваться ботом*\n\n' +
    '💱 Конвертация валют:\n' +
    'Например:\n' +
    '`100 USD to EUR`\n' +
    '`2500 RUB to KZT`\n' +
    '`100 kzt in rub`\n\n' +
    '🧮 Калькулятор:\n' +
    '`(15 + 7) * 2`\n' +
    '`2^10 + 5*(3-1)`\n\n' +
    '📌 Список валют — команда /currencies или кнопка "Список валют".';

  bot.sendMessage(chatId, text, { parse_mode: 'Markdown' });
}

// /start, /help, /currencies

bot.onText(/\/start/, (msg) => {
  sendStart(msg.chat.id);
});

bot.onText(/\/help/, (msg) => {
  sendHelp(msg.chat.id);
});

bot.onText(/\/currencies/, (msg) => {
  sendCurrencyList(msg.chat.id);
});

bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const text = (msg.text || '').trim();

  if (!text) return;
  if (text.startsWith('/')) return;

  //Кнопки

  if (text === 'Список валют') {
    sendCurrencyList(chatId);
    return;
  }

  if (text === '/start') {
    sendStart(chatId);
    return;
  }

  if (text === '/help') {
    sendHelp(chatId);
    return;
  }

  //Попытка конвертации

  const conv = text.match(currencyRegex);
  if (conv) {
    const [, amountStr, fromCurRaw, toCurRaw] = conv;
    const amount = parseFloat(amountStr.replace(',', '.'));
    const fromCur = fromCurRaw.toUpperCase();
    const toCur = toCurRaw.toUpperCase();

    if (Number.isNaN(amount)) {
      bot.sendMessage(
        chatId,
        'Неверная сумма. Например: `100 USD to EUR`',
        { parse_mode: 'Markdown' }
      );
      return;
    }

    await handleCurrencyConversion(chatId, amount, fromCur, toCur);
    return;
  }

  //Калькулятор

  await handleMathExpression(chatId, text);
});

//Список валют

function sendCurrencyList(chatId) {
  const text =
    '📋 *Основные валюты:*\n\n' +
    'USD — доллар США\n' +
    'EUR — евро\n' +
    'RUB — российский рубль\n' +
    'KZT — тенге Казахстана\n' +
    'GBP — фунт стерлингов\n' +
    'CNY — китайский юань\n' +
    'JPY — японская иена\n' +
    'CHF — швейцарский франк\n' +
    'AUD — австралийский доллар\n' +
    'CAD — канадский доллар\n\n' +
    '_Можно вводить любые ISO-коды валют._';

  bot.sendMessage(chatId, text, { parse_mode: 'Markdown' });
}

//Конвертация

async function handleCurrencyConversion(chatId, amount, fromCur, toCur) {
  try {
    if (fromCur === toCur) {
      bot.sendMessage(chatId, 'Валюты совпадают');
      return;
    }

    const url = `${OPEN_RATE_API_BASE}/${encodeURIComponent(fromCur)}`;
    const res = await fetch(url);

    if (!res.ok) {
      bot.sendMessage(chatId, 'Ошибка соединения с API.');
      return;
    }

    const data = await res.json();

    if (data.result !== 'success') {
      bot.sendMessage(chatId, 'Ошибка API. Попробуйте позже.');
      return;
    }

    if (!data.rates || typeof data.rates[toCur] !== 'number') {
      bot.sendMessage(chatId, 'Неподдерживаемая валюта.');
      return;
    }

    const rate = data.rates[toCur];
    const result = amount * rate;

    //Актуальная дата курса валют
    let dateStr = '';
    if (data.time_last_update_utc) {
      const d = new Date(data.time_last_update_utc);
      if (!isNaN(d)) {
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const yyyy = d.getUTCFullYear();
        dateStr = `${dd}.${mm}.${yyyy}`;
      }
    }

    let reply = `${amount} ${fromCur} = ${result.toFixed(2)} ${toCur}`;
    if (dateStr) {
      reply += ` (по курсу на ${dateStr})`;
    }

    bot.sendMessage(chatId, reply);

  } catch (err) {
    console.error(err);
    bot.sendMessage(chatId, 'Произошла ошибка при конвертации.');
  }
}

//Калькулятор

async function handleMathExpression(chatId, expr) {
  try {
    const result = math.evaluate(expr);
    bot.sendMessage(chatId, `${expr} = ${result}`);
  } catch {
    bot.sendMessage(chatId, 'Не удалось понять выражение.');
  }
}
