import os
import logging
import requests
from flask import Flask, request

logging.basicConfig(level=logging.INFO)

BOT_TOKEN = os.getenv("BOT_TOKEN", "9125304243:AAHGxP2CVQKBFUkheoiYZb7B6_Ej1XMYTFI")
ADMIN_CHAT_ID = 8896331803
CARD_NUMBER = "4169 7388 5934 7480"
STORE_NAME = "ALSEPET Store / ALVEX Market"
TELEGRAM_API = f"https://api.telegram.org/bot{BOT_TOKEN}"

PACKAGES = {
    "pkg_1d_1m": ("1 günlük", "1m"),
    "pkg_14d_7m": ("14 günlük", "7m"),
    "pkg_30d_10m": ("Aylıq", "10m"),
}

app = Flask(__name__)


def send_message(chat_id: int, text: str):
    try:
        requests.post(
            f"{TELEGRAM_API}/sendMessage",
            json={
                "chat_id": chat_id,
                "text": text,
                "parse_mode": "HTML",
            },
            timeout=10,
        )
    except Exception as exc:
        logging.error("Mesaj gönderilemedi: %s", exc)


def forward_message(chat_id: int, from_chat_id: int, message_id: int):
    try:
        requests.post(
            f"{TELEGRAM_API}/forwardMessage",
            json={
                "chat_id": chat_id,
                "from_chat_id": from_chat_id,
                "message_id": message_id,
            },
            timeout=10,
        )
    except Exception as exc:
        logging.error("Mesaj yönlendirilemedi: %s", exc)


@app.get("/")
def health():
    return {"status": "ok", "service": STORE_NAME}


@app.post("/webhook")
def webhook():
    data = request.get_json(silent=True) or {}
    message = data.get("message")
    if not message:
        return {"ok": True}

    chat_id = message["chat"]["id"]
    message_id = message["message_id"]
    user = message.get("from", {})
    full_name = f"{user.get('first_name', '')} {user.get('last_name', '')}".strip() or "İstifadəçi"
    username = f"@{user['username']}" if user.get("username") else "username yoxdur"
    text = (message.get("text") or "").strip()

    if text.startswith("/start"):
        parts = text.split(maxsplit=1)
        param = parts[1].strip() if len(parts) > 1 else ""

        if param in PACKAGES:
            pkg_name, price = PACKAGES[param]
            user_msg = (
                f"Salam <b>{full_name}</b>! <b>{STORE_NAME}</b> üçün <b>5-ci elan</b> paketi seçildi:\n\n"
                f"📦 Paket: <b>{pkg_name}</b>\n"
                f"💰 Qiymət: <b>{price}</b>\n"
                f"💳 Ödəniş kartı: <code>{CARD_NUMBER}</code>\n\n"
                f"Ödənişi etdikdən sonra qəbz/çek şəklini və ya ödəniş məlumatını birbaşa bura göndər."
            )
            send_message(chat_id, user_msg)

            admin_msg = (
                f"🔔 <b>Yeni Paket Seçimi (5-ci Elan)</b>\n"
                f"👤 İstifadəçi: <b>{full_name}</b> ({username})\n"
                f"🆔 İstifadəçi ID: <code>{chat_id}</code>\n"
                f"📦 Paket: <b>{pkg_name} — {price}</b>"
            )
            send_message(ADMIN_CHAT_ID, admin_msg)
        else:
            welcome_msg = (
                f"Salam <b>{full_name}</b>! <b>{STORE_NAME}</b> rəsmi botuna xoş gəlmisən.\n\n"
                f"<b>5-ci elan paketləri:</b>\n"
                f"• 1 günlük — <b>1m</b>\n"
                f"• 14 günlük — <b>7m</b>\n"
                f"• Aylıq — <b>10m</b>\n\n"
                f"💳 Ödəniş kartı: <code>{CARD_NUMBER}</code>\n"
                f"Ödəniş qəbzini bura göndərə bilərsən."
            )
            send_message(chat_id, welcome_msg)
        return {"ok": True}

    if chat_id != ADMIN_CHAT_ID:
        summary = (
            f"📩 <b>İstifadəçidən Yeni Məlumat / Qəbz</b>\n"
            f"👤 Ad: <b>{full_name}</b> ({username})\n"
            f"🆔 ID: <code>{chat_id}</code>\n"
            f"💬 Mətn: {text or '[Şəkil / Fayl göndərildi]'}"
        )
        send_message(ADMIN_CHAT_ID, summary)
        forward_message(ADMIN_CHAT_ID, chat_id, message_id)
        send_message(
            chat_id,
            "Məlumatın adminə göndərildi. Təsdiqləndikdən sonra 5-ci elan üçün məlumat veriləcək."
        )

    return {"ok": True}


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
