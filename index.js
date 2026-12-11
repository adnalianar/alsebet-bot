const TelegramBot = require("node-telegram-bot-api");
const express = require("express");
const crypto = require("crypto");

const TOKEN = process.env.BOT_TOKEN || "9125304243:AAHGxP2CVQKBFUkheoiYZb7B6_Ej1XMYTFI";
const ADMIN_CHAT_ID = Number(process.env.ADMIN_CHAT_ID || 8896331803);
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

const pendingRequests = new Map();
const premiumUsers = new Map();

function generateHash(userId) {
  const raw = `${userId}:${Date.now()}:${crypto.randomBytes(8).toString("hex")}`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 20);
}

app.get("/", (req, res) => {
  res.status(200).send("ALSEBET Bot aktivdir ✅");
});

app.get("/api/check-premium/:userId", (req, res) => {
  const data = premiumUsers.get(Number(req.params.userId));
  if (!data) {
    return res.status(200).json({ premium: false });
  }
  return res.status(200).json({ premium: true, ...data });
});

bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  console.log(`/start gəldi -> chatId: ${chatId}`);

  try {
    if (chatId === ADMIN_CHAT_ID) {
      await bot.sendMessage(
        chatId,
        "Salam 👋 İstifadəçilərdən gələn mesaj və şəkillər bura düşəcək."
      );
      return;
    }

    await bot.sendMessage(
      chatId,
      "Salam! Mesajını və ya şəklinizi göndərə bilərsiniz."
    );
  } catch (err) {
    console.error("/start cavab xətası:", err.message);
  }
});

// Adi mətn mesajlarını ADMIN_CHAT_ID-yə göndərir
bot.on("message", async (msg) => {
  if (!msg.text || msg.text.startsWith("/start") || msg.photo) return;

  const senderId = msg.from?.id;
  console.log(`Mesaj gəldi -> kimdən: ${senderId}, mətn: "${msg.text}"`);

  if (!senderId) return;

  if (senderId === ADMIN_CHAT_ID) {
    await bot.sendMessage(ADMIN_CHAT_ID, `Admin mesajı qəbul edildi: ${msg.text}`).catch(() => {});
    return;
  }

  const senderName =
    [msg.from.first_name, msg.from.last_name].filter(Boolean).join(" ") || "İstifadəçi";
  const usernameTag = msg.from.username ? `@${msg.from.username}` : "yoxdur";

  const forwardText =
    `💬 Yeni Mesaj\n` +
    `Kimdən: ${senderName} (${usernameTag})\n` +
    `User ID: ${senderId}\n` +
    `Mətn: ${msg.text}`;

  try {
    await bot.sendMessage(ADMIN_CHAT_ID, forwardText);
    await bot.sendMessage(senderId, "✅ Mesajınız göndərildi.");
  } catch (err) {
    console.error("Mətni adminə göndərmə xətası:", err.message);
    await bot.sendMessage(senderId, "❌ Mesaj göndərilərkən xəta baş verdi.").catch(() => {});
  }
});

// İstifadəçi şəkil atanda işləyir
bot.on("photo", async (msg) => {
  const senderId = msg.from.id;
  console.log(`Şəkil gəldi -> kimdən: ${senderId}`);

  if (senderId === ADMIN_CHAT_ID) {
    await bot.sendMessage(ADMIN_CHAT_ID, "Şəkil qəbul olundu (admin göndərişi).").catch(() => {});
    return;
  }

  const photos = msg.photo || [];
  const bestPhoto = photos[photos.length - 1];
  if (!bestPhoto) return;

  const reqId = `REQ-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
  const senderName =
    [msg.from.first_name, msg.from.last_name].filter(Boolean).join(" ") || "İstifadəçi";
  const usernameTag = msg.from.username ? `@${msg.from.username}` : "yoxdur";

  pendingRequests.set(reqId, {
    reqId,
    userId: senderId,
    senderName,
    username: usernameTag,
    status: "pending"
  });

  try {
    await bot.sendMessage(senderId, "⏳ Şəklin göndərildi. Admin təsdiqini gözlə...");

    const caption =
      `📩 Yeni Premium Sorğusu\n` +
      `Sorğu ID: ${reqId}\n` +
      `İstifadəçi: ${senderName} (${usernameTag})\n` +
      `User ID: ${senderId}`;

    await bot.sendPhoto(ADMIN_CHAT_ID, bestPhoto.file_id, {
      caption,
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ Hə", callback_data: `yes:${reqId}` },
            { text: "❌ Yox", callback_data: `no:${reqId}` }
          ]
        ]
      }
    });
  } catch (err) {
    console.error("Şəkli adminə göndərmə xətası:", err.message);
  }
});

bot.on("callback_query", async (query) => {
  if (query.from.id !== ADMIN_CHAT_ID) {
    await bot.answerCallbackQuery(query.id, { text: "İcazəniz yoxdur.", show_alert: true }).catch(() => {});
    return;
  }

  const [decision, reqId] = (query.data || "").split(":");
  const item = pendingRequests.get(reqId);

  if (!item) {
    await bot.answerCallbackQuery(query.id, { text: "Sorğu tapılmadı." }).catch(() => {});
    return;
  }

  if (item.status !== "pending") {
    await bot.answerCallbackQuery(query.id, { text: "Bu sorğuya artıq cavab verilib." }).catch(() => {});
    return;
  }

  try {
    if (decision === "yes") {
      const hashCode = generateHash(item.userId);
      item.status = "approved";

      premiumUsers.set(item.userId, {
        hash: hashCode,
        premium: true,
        approvedAt: new Date().toISOString()
      });

      await bot.sendMessage(
        item.userId,
        `🎉 Sorğun təsdiqləndi! Premium hesabın aktivləşdirildi.\n\n` +
          `🔑 Sənin Hash Kodun:\n${hashCode}\n\n` +
          `Bu kodu tətbiqdə/saytda istifadə edə bilərsən.`
      );

      await bot.editMessageCaption(
        `${query.message.caption || ""}\n\nNəticə: ✅ HƏ (Hash göndərildi: ${hashCode})`,
        {
          chat_id: query.message.chat.id,
          message_id: query.message.message_id
        }
      );

      await bot.answerCallbackQuery(query.id, { text: "Təsdiqləndi və hash göndərildi!" });
    } else if (decision === "no") {
      item.status = "rejected";

      await bot.sendMessage(item.userId, "❌ Sorğun rədd edildi. Premium status verilmədi.");

      await bot.editMessageCaption(
        `${query.message.caption || ""}\n\nNəticə: ❌ YOX (Rədd edildi)`,
        {
          chat_id: query.message.chat.id,
          message_id: query.message.message_id
        }
      );

      await bot.answerCallbackQuery(query.id, { text: "Rədd edildi." });
    }
  } catch (err) {
    console.error("Callback emalı xətası:", err.message);
  }
});

bot.on("polling_error", (err) => {
  console.error("Polling xətası:", err.message);
});

bot.getMe()
  .then((me) => {
    console.log(`Bot aktivdir: @${me.username}`);
    return bot.sendMessage(
      ADMIN_CHAT_ID,
      `🚀 ${me.first_name} (@${me.username}) işə düşdü və qoşuldu!`
    );
  })
  .catch((err) => {
    console.error("Başlanğıc xətası:", err.message);
  });

app.listen(PORT, () => {
  console.log(`Server ${PORT} portunda işləyir`);
});
