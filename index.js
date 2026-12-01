const crypto = require("crypto");
const http = require("http");
const TelegramBot = require("node-telegram-bot-api");

const TOKEN = process.env.BOT_TOKEN;
const PORT = process.env.PORT || 3000;
const CARD_NUMBER = "4169 7388 5934 7480";

http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("alsebet_bot Web Service is running");
}).listen(PORT, () => {
  console.log(`Web Service ${PORT} portunda aktivdir.`);
});

if (!TOKEN) {
  console.error("Xəta: BOT_TOKEN mühit dəyişəni təyin edilməyib.");
  process.exit(1);
}

const bot = new TelegramBot(TOKEN, { polling: true });

bot.onText(/^\/start(?:\s+(.+))?$/, (msg, match) => {
  const chatId = msg.chat.id;
  const payload = match && match[1] ? match[1].trim() : "general";

  let text = "";
  if (payload.startsWith("pkg_")) {
    text =
      `💎 *ALSEPET Store — Paket Seçimi:* \`${payload}\`\n\n` +
      `1️⃣ Ödənişi bu karta göndərin: \`${CARD_NUMBER}\`\n` +
      `2️⃣ Ödəniş çekinin şəklini bu çata göndərin.\n` +
      `3️⃣ Təsdiqdən sonra sizə *Hash Kod* təqdim olunacaq.`;
  } else if (payload.startsWith("order_")) {
    const amount = payload.replace("order_", "");
    text =
      `🛒 *Sifariş Qeydə Alındı*\n` +
      `Məbləğ: *${amount}*\n` +
      `Ödəniş kartı: \`${CARD_NUMBER}\`\n` +
      `Çeki göndərin, sifarişiniz təsdiqlənsin.`;
  } else {
    text =
      `👋 *ALSEPET Store* rəsmi botuna xoş gəlmisiniz!\n` +
      `Paket və ya sifariş üçün saytdan seçim edə və ya ödəniş çekini buraya göndərə bilərsiniz.`;
  }

  bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
});

function sendReceiptConfirmation(chatId) {
  const hashCode = "HASH-" + crypto.randomBytes(4).toString("hex").toUpperCase();
  bot.sendMessage(
    chatId,
    `✅ Çekiniz qəbul edildi.\n` +
      `Aktivləşdirmə kodunuz: \`${hashCode}\`\n` +
      `Bu kodu saytdakı *Premium* bölməsinə daxil edə bilərsiniz.`,
    { parse_mode: "Markdown" }
  );
}

bot.on("photo", (msg) => sendReceiptConfirmation(msg.chat.id));
bot.on("document", (msg) => sendReceiptConfirmation(msg.chat.id));

console.log("alsebet_bot (Node.js) uğurla işə düşdü.");
