const TelegramBot = require("node-telegram-bot-api");
const express = require("express");
const crypto = require("crypto");

const TOKEN = process.env.BOT_TOKEN || "9125304243:AAHGxP2CVQKBFUkheoiYZb7B6_Ej1XMYTFI";
const ADMIN_CHAT_ID = Number(process.env.ADMIN_CHAT_ID || 1580270121);
const PORT = process.env.PORT || 3000;

if (!TOKEN) {
  console.error("Xəta: BOT_TOKEN təyin edilməyib.");
  process.exit(1);
}

const bot = new TelegramBot(TOKEN, { polling: true });
const app = express();

app.use(express.json());

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

const orders = new Map();
const issuedHashes = new Map();

// Öz saytın/tətbiqin üçün hash kod yaradan funksiya
function createAppHash(userId, extra = "") {
  const raw = `${userId}:${Date.now()}:${extra}:${crypto.randomBytes(8).toString("hex")}`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

app.get("/", (req, res) => {
  res.status(200).send("ALSEBET Bot aktivdir ✅");
});

// Veb saytdan yeni sifariş bildirişi
app.post("/api/order", async (req, res) => {
  try {
    const {
      orderId = `ORD-${Date.now().toString().slice(-6)}`,
      customerName = "Müştəri",
      phone = "Qeyd edilməyib",
      items = "Sifariş",
      total = "0 AZN",
      note = ""
    } = req.body || {};

    orders.set(orderId, {
      orderId,
      customerName,
      phone,
      items,
      total,
      note,
      status: "pending",
      createdAt: new Date().toLocaleString("az-AZ")
    });

    const text =
      `🛒 Yeni Sifariş / Ödəniş Sorğusu\n` +
      `━━━━━━━━━━━━━━━\n` +
      `🆔 Kod: ${orderId}\n` +
      `👤 Müştəri: ${customerName}\n` +
      `📞 Əlaqə: ${phone}\n` +
      `📦 Məhsullar: ${items}\n` +
      `💰 Məbləğ: ${total}\n` +
      (note ? `📝 Qeyd: ${note}\n` : "") +
      `📌 Status: Gözləmədə`;

    await bot.sendMessage(ADMIN_CHAT_ID, text, {
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ Təsdiqlə", callback_data: `approve:${orderId}` },
            { text: "❌ İmtina Et", callback_data: `reject:${orderId}` }
          ]
        ]
      }
    });

    return res.status(200).json({ ok: true, orderId });
  } catch (err) {
    console.error("Sifariş göndərilərkən xəta:", err.message);
    return res.status(500).json({ ok: false, error: "Telegram bildirişi göndərilə bilmədi" });
  }
});

// Öz tətbiqində hash kodu yoxlamaq üçün endpoint (demo məqsədli)
app.post("/api/verify-hash", (req, res) => {
  const { hash } = req.body || {};
  const record = issuedHashes.get(hash);

  if (!record) {
    return res.status(404).json({ ok: false, premium: false, message: "Hash kod tapılmadı" });
  }

  return res.status(200).json({
    ok: true,
    premium: true,
    userId: record.userId,
    createdAt: record.createdAt
  });
});

// /start komandası
bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  try {
    await bot.sendMessage(
      chatId,
      `Salam! Bot aktivdir.\n` +
        `Sənin Chat ID-n: ${chatId}\n\n` +
        `Əmrlər:\n` +
        `• /photo — Nümunə şəkil göndər\n` +
        `• /hash — Öz tətbiqin üçün premium hash kod yarat\n` +
        `• /status — Bot vəziyyəti\n` +
        `• /test — Test sifariş göndər`
    );
  } catch (err) {
    console.error("/start xətası:", err.message);
  }
});

// /photo komandası — şəkil göndərmə testi
bot.onText(/\/photo/, async (msg) => {
  const chatId = msg.chat.id;
  try {
    await bot.sendPhoto(
      chatId,
      "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a7/React-icon.svg/640px-React-icon.svg.png",
      { caption: "📷 Test şəkli uğurla göndərildi!" }
    );
  } catch (err) {
    console.error("Şəkil göndərilmədi:", err.message);
    await bot.sendMessage(chatId, "Şəkil göndərilərkən xəta baş verdi: " + err.message);
  }
});

// /hash komandası — öz layihən üçün premium açar/hash yaradır
bot.onText(/\/hash/, async (msg) => {
  const chatId = msg.chat.id;
  try {
    const hash = createAppHash(chatId, "premium");
    issuedHashes.set(hash, {
      userId: chatId,
      premium: true,
      createdAt: new Date().toISOString()
    });

    await bot.sendMessage(
      chatId,
      `🔐 Öz tətbiqin üçün Premium Hash Kod yaradıldı:\n\n` +
        `Hash: ${hash}\n` +
        `Status: PREMIUM (tətbiq daxili)\n` +
        `İstifadəçi ID: ${chatId}`
    );
  } catch (err) {
    console.error("/hash xətası:", err.message);
  }
});

// /status komandası
bot.onText(/\/status/, async (msg) => {
  if (msg.chat.id !== ADMIN_CHAT_ID) return;
  try {
    await bot.sendMessage(
      msg.chat.id,
      `🟢 Bot aktivdir\nAdmin ID: ${ADMIN_CHAT_ID}\nSifarişlər: ${orders.size}\nHash sayı: ${issuedHashes.size}`
    );
  } catch (err) {
    console.error("/status xətası:", err.message);
  }
});

// /test komandası
bot.onText(/\/test/, async (msg) => {
  if (msg.chat.id !== ADMIN_CHAT_ID) return;
  try {
    const testId = `TEST-${Math.floor(1000 + Math.random() * 9000)}`;
    orders.set(testId, {
      orderId: testId,
      customerName: "Test İstifadəçi",
      phone: "+994 50 000 00 00",
      items: "Test məhsul x1",
      total: "15.00 AZN",
      status: "pending"
    });

    await bot.sendMessage(
      msg.chat.id,
      `🧪 Test Sifarişi\n🆔 Kod: ${testId}\n💰 Məbləğ: 15.00 AZN`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              { text: "✅ Təsdiqlə", callback_data: `approve:${testId}` },
              { text: "❌ İmtina Et", callback_data: `reject:${testId}` }
            ]
          ]
        }
      }
    );
  } catch (err) {
    console.error("/test xətası:", err.message);
  }
});

// Adi mətn mesajlarına cavab (əmr olmayan mətnlər)
bot.on("message", async (msg) => {
  const text = msg.text || "";
  if (!text || text.startsWith("/")) return;

  try {
    await bot.sendMessage(
      msg.chat.id,
      `Sən yazdın: "${text}"\n\nŞəkil üçün /photo, hash kod üçün /hash yaza bilərsən.`
    );
  } catch (err) {
    console.error("Mesaj cavab xətası:", err.message);
  }
});

// Inline düymələrə klikləmə
bot.on("callback_query", async (query) => {
  if (query.from.id !== ADMIN_CHAT_ID) {
    await bot.answerCallbackQuery(query.id, { text: "İcazəniz yoxdur.", show_alert: true });
    return;
  }

  const [action, orderId] = (query.data || "").split(":");
  const order = orders.get(orderId);

  if (!order) {
    await bot.answerCallbackQuery(query.id, { text: "Sifariş tapılmadı." });
    return;
  }

  if (order.status !== "pending") {
    await bot.answerCallbackQuery(query.id, { text: `Artıq işlənib: ${order.status}` });
    return;
  }

  order.status = action === "approve" ? "approved" : "rejected";
  const statusLabel = action === "approve" ? "✅ TƏSDİQLƏNDİ" : "❌ İMTİNA EDİLDİ";

  try {
    const baseText = query.message?.text || `Sifariş kodu: ${orderId}`;
    await bot.editMessageText(`${baseText}\n\nYekun qərar: ${statusLabel}`, {
      chat_id: query.message.chat.id,
      message_id: query.message.message_id
    });
  } catch (err) {
    console.error("Mesaj yenilənmədi:", err.message);
  }

  await bot.answerCallbackQuery(query.id, { text: statusLabel });
});

bot.on("polling_error", (err) => {
  console.error("Polling xətası:", err.message);
});

bot.getMe()
  .then((me) => {
    console.log(`Bot işə düşdü: @${me.username}`);
    return bot.sendMessage(
      ADMIN_CHAT_ID,
      `🚀 ${me.first_name} (@${me.username}) aktivləşdi və sənin hesabına bağlandı!`
    );
  })
  .catch((err) => {
    console.error("Bot başlanğıc xətası:", err.message);
  });

app.listen(PORT, () => {
  console.log(`HTTP server ${PORT} portunda işləyir`);
});
