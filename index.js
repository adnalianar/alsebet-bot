const TelegramBot = require("node-telegram-bot-api");
const express = require("express");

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

// CORS icazəsi (veb saytından sorğu göndərmək üçün)
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

// Yaddaşda saxlanılan sifarişlər
const orders = new Map();

// Sağlamlıq yoxlanışı (Render / Uptime üçün)
app.get("/", (req, res) => {
  res.status(200).send("ALSEBET Bot aktivdir ✅");
});

// Veb saytdan yeni sifariş / ödəniş bildirişi qəbul edən endpoint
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

    const orderData = {
      orderId,
      customerName,
      phone,
      items,
      total,
      note,
      status: "pending",
      createdAt: new Date().toLocaleString("az-AZ")
    };

    orders.set(orderId, orderData);

    const text =
      `🛒 *Yeni Sifariş / Ödəniş Sorğusu*\n` +
      `━━━━━━━━━━━━━━━\n` +
      `🆔 *Kod:* \`${orderId}\`\n` +
      `👤 *Müştəri:* ${customerName}\n` +
      `📞 *Əlaqə:* ${phone}\n` +
      `📦 *Məhsullar:* ${items}\n` +
      `💰 *Məbləğ:* *${total}*\n` +
      (note ? `📝 *Qeyd:* ${note}\n` : "") +
      `📌 *Status:* Gözləmədə`;

    await bot.sendMessage(ADMIN_CHAT_ID, text, {
      parse_mode: "Markdown",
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

// /start komandası
bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  const isAdmin = chatId === ADMIN_CHAT_ID;

  try {
    if (isAdmin) {
      await bot.sendMessage(
        chatId,
        `Salam Anar 👋\n\nBot sənin *${ADMIN_CHAT_ID}* ID-li Telegram hesabına uğurla qoşulub.\n\n` +
          `Mövcud əmrlər:\n` +
          `• /status — Bot və server vəziyyəti\n` +
          `• /test — Test bildirişi göndər\n` +
          `• /orders — Son sifarişlər`,
        { parse_mode: "Markdown" }
      );
    } else {
      await bot.sendMessage(
        chatId,
        `Salam! Bu bot sifariş və ödəniş bildirişləri üçündür.\nSənin Chat ID-n: \`${chatId}\``,
        { parse_mode: "Markdown" }
      );
    }
  } catch (err) {
    console.error("/start cavab xətası:", err.message);
  }
});

// /status komandası
bot.onText(/\/status/, async (msg) => {
  if (msg.chat.id !== ADMIN_CHAT_ID) return;

  try {
    await bot.sendMessage(
      msg.chat.id,
      `🟢 *Bot aktivdir*\n👑 Admin ID: \`${ADMIN_CHAT_ID}\`\n📦 Yaddaşdakı sifariş sayı: *${orders.size}*\n🕒 Vaxt: ${new Date().toLocaleString("az-AZ")}`,
      { parse_mode: "Markdown" }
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
      status: "pending",
      createdAt: new Date().toLocaleString("az-AZ")
    });

    await bot.sendMessage(
      msg.chat.id,
      `🧪 *Test Sifarişi*\n🆔 Kod: \`${testId}\`\n💰 Məbləğ: *15.00 AZN*`,
      {
        parse_mode: "Markdown",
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

// /orders komandası
bot.onText(/\/orders/, async (msg) => {
  if (msg.chat.id !== ADMIN_CHAT_ID) return;

  try {
    if (orders.size === 0) {
      await bot.sendMessage(msg.chat.id, "Hələ ki heç bir sifariş qeydə alınmayıb.");
      return;
    }

    const recentOrders = Array.from(orders.values()).slice(-5).reverse();
    const listText = recentOrders
      .map((o) => `• \`${o.orderId}\` — ${o.customerName} (${o.total}) [${o.status}]`)
      .join("\n");

    await bot.sendMessage(msg.chat.id, `📋 *Son sifarişlər:*\n\n${listText}`, {
      parse_mode: "Markdown"
    });
  } catch (err) {
    console.error("/orders xətası:", err.message);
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
    await bot.answerCallbackQuery(query.id, {
      text: `Bu sifariş artıq işlənib: ${order.status}`
    });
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

// Polling səhvlərini tutmaq
bot.on("polling_error", (err) => {
  console.error("Polling xətası:", err.message);
});

// Bot işə düşəndə adminə xəbər ver
bot.getMe()
  .then((me) => {
    console.log(`Bot işə düşdü: @${me.username}`);
    return bot.sendMessage(
      ADMIN_CHAT_ID,
      `🚀 *${me.first_name}* (@${me.username}) aktivləşdi və sənin hesabına bağlandı!`,
      { parse_mode: "Markdown" }
    );
  })
  .catch((err) => {
    console.error("Bot başlanğıc xətası:", err.message);
  });

app.listen(PORT, () => {
  console.log(`HTTP server ${PORT} portunda işləyir`);
});
