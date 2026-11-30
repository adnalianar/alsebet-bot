import os
import secrets
import logging
import requests
from flask import Flask, request

logging.basicConfig(level=logging.INFO)

BOT_TOKEN = os.getenv("BOT_TOKEN", "9125304243:AAHGxP2CVQKBFUkheoiYZb7B6_Ej1XMYTFI")
ADMIN_CHAT_ID = int(os.getenv("ADMIN_CHAT_ID", "8896331803"))
CARD_NUMBER = "4169 7388 5934 7480"
STORE_NAME = "ALSEPET Store / ALVEX Market"
RENDER_URL = os.getenv("RENDER_EXTERNAL_URL", "https://alsebet-bot.onrender.com").rstrip("/")
TELEGRAM_API = f"https://api.telegram.org/bot{BOT_TOKEN}"

PACKAGES = {
    "pkg_1d_1m": ("1 günlük", "1m", 1),
    "pkg_14d_7m": ("14 günlük", "7m", 14),
    "pkg_30d_10m": ("Aylıq", "10m", 30),
}

# İstifadəçinin seçdiyi üsul / müraciət və çek gözləmə vəziyyəti
user_requests = {}
# Adminin təsdiq/rədd gözləyən müraciətləri: req_id -> dict
pending_approvals = {}

app = Flask(__name__)


def tg_post(method: str, payload: dict):
    try:
        resp = requests.post(f"{TELEGRAM_API}/{method}", json=payload, timeout=10)
        if not resp.ok:
            logging.error("Telegram API xətası (%s): %s", method, resp.text)
        return resp
    except Exception as exc:
        logging.error("Sorğu xətası (%s): %s", method, exc)
        return None


def send_message(chat_id: int, text: str, reply_markup: dict | None = None):
    payload = {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "HTML",
    }
    if reply_markup:
        payload["reply_markup"] = reply_markup
    tg_post("sendMessage", payload)


def send_photo_with_buttons(chat_id: int, photo_file_id: str, caption: str, req_id: str):
    payload = {
        "chat_id": chat_id,
        "photo": photo_file_id,
        "caption": caption,
        "parse_mode": "HTML",
        "reply_markup": {
            "inline_keyboard": [[
                {"text": "✅ İcazə ver", "callback_data": f"allow:{req_id}"},
                {"text": "❌ Rədd et", "callback_data": f"deny:{req_id}"},
            ]]
        },
    }
    tg_post("sendPhoto", payload)


def edit_photo_caption(chat_id: int, message_id: int, caption: str):
    tg_post("editMessageCaption", {
        "chat_id": chat_id,
        "message_id": message_id,
        "caption": caption,
        "parse_mode": "HTML",
    })


def answer_callback(callback_query_id: str, text: str):
    tg_post("answerCallbackQuery", {
        "callback_query_id": callback_query_id,
        "text": text,
        "show_alert": False,
    })


def setup_webhook():
    if BOT_TOKEN and RENDER_URL:
        webhook_url = f"{RENDER_URL}/webhook"
        tg_post("setWebhook", {"url": webhook_url})
        logging.info("Webhook quraşdırıldı: %s", webhook_url)


@app.get("/")
def health():
    return {"status": "ok", "service": STORE_NAME}


@app.post("/webhook")
def webhook():
    data = request.get_json(silent=True) or {}

    # 1. Admin düyməyə basanda (İcazə ver / Rədd et)
    callback = data.get("callback_query")
    if callback:
        cb_id = callback["id"]
        from_user = callback.get("from", {})
        clicker_id = from_user.get("id")
        cb_data = callback.get("data", "")
        msg = callback.get("message", {})
        cb_chat_id = msg.get("chat", {}).get("id")
        cb_msg_id = msg.get("message_id")
        old_caption = msg.get("caption", "")

        if clicker_id != ADMIN_CHAT_ID:
            answer_callback(cb_id, "Bu düymə yalnız admin üçündür.")
            return {"ok": True}

        if ":" in cb_data:
            action, req_id = cb_data.split(":", 1)
            item = pending_approvals.pop(req_id, None)

            if not item:
                answer_callback(cb_id, "Bu müraciət artıq emal olunub.")
                return {"ok": True}

            target_user_id = item["user_id"]
            method_label = item["method_label"]
            days = item["days"]

            if action == "allow":
                hash_code = "HASH-" + secrets.token_hex(4).upper()
                send_message(
                    target_user_id,
                    f"✅ <b>Müraciətiniz təsdiqləndi (İcazə verildi)!</b>\n\n"
                    f"📌 Üsul / Paket: <b>{method_label}</b>\n"
                    f"🔑 Hash kodunuz: <code>{hash_code}</code>\n\n"
                    f"Bu hash kodu saytda daxil edərək <b>{days} gün</b> icazələri aktivləşdirə bilərsiniz."
                )
                if cb_chat_id and cb_msg_id:
                    edit_photo_caption(
                        cb_chat_id,
                        cb_msg_id,
                        f"{old_caption}\n\n✅ <b>İCAZƏ VERİLDİ</b> | Hash kod göndərildi: <code>{hash_code}</code>",
                    )
                answer_callback(cb_id, "İcazə verildi və hash kod göndərildi.")
            elif action == "deny":
                send_message(
                    target_user_id,
                    f"❌ <b>Müraciətiniz rədd edildi.</b>\n\n"
                    f"📌 Üsul / Paket: <b>{method_label}</b>\n"
                    f"Ödəniş çeki təsdiqlənmədiyi üçün hash kod göndərilmədi."
                )
                if cb_chat_id and cb_msg_id:
                    edit_photo_caption(
                        cb_chat_id,
                        cb_msg_id,
                        f"{old_caption}\n\n❌ <b>RƏDD EDİLDİ</b> | Hash kod göndərilmədi.",
                    )
                answer_callback(cb_id, "Rədd edildi. Hash kod göndərilmədi.")

        return {"ok": True}

    # 2. Adi mesajlar (/start, çek şəkli və ya mətn)
    message = data.get("message")
    if not message:
        return {"ok": True}

    chat_id = message["chat"]["id"]
    user = message.get("from", {})
    full_name = f"{user.get('first_name', '')} {user.get('last_name', '')}".strip() or "İstifadəçi"
    username = f"@{user['username']}" if user.get("username") else "username yoxdur"
    text = (message.get("text") or "").strip()
    photos = message.get("photo") or []

    if text.startswith("/start"):
        parts = text.split(maxsplit=1)
        param = parts[1].strip() if len(parts) > 1 else ""

        if param in PACKAGES:
            pkg_name, price, days = PACKAGES[param]
            method_label = f"{pkg_name} ({price})"
        elif param.startswith("order_"):
            method_label = f"Sifariş ({param.replace('order_', '')})"
            days = 30
        elif param:
            method_label = param
            days = 30
        else:
            method_label = "Ümumi müraciət"
            days = 30

        user_requests[chat_id] = {
            "method_label": method_label,
            "days": days,
            "awaiting_receipt": True,
        }

        send_message(
            chat_id,
            f"Salam <b>{full_name}</b>! <b>{STORE_NAME}</b> üçün müraciətiniz qəbul edildi.\n\n"
            f"📌 Seçilən üsul / paket: <b>{method_label}</b>\n"
            f"💳 Ödəniş kartı: <code>{CARD_NUMBER}</code>\n\n"
            f"Zəhmət olmasa <b>ödəniş çekinin şəklini</b> bura göndərin."
        )

        if chat_id != ADMIN_CHAT_ID:
            send_message(
                ADMIN_CHAT_ID,
                f"🔔 <b>Yeni Müraciət Qəbul Edildi</b>\n"
                f"👤 İstifadəçi: <b>{full_name}</b> ({username})\n"
                f"🆔 ID: <code>{chat_id}</code>\n"
                f"📌 Seçilən üsul / paket: <b>{method_label}</b>"
            )
        return {"ok": True}

    if chat_id != ADMIN_CHAT_ID:
        req_state = user_requests.get(chat_id) or {
            "method_label": "Ümumi müraciət",
            "days": 30,
            "awaiting_receipt": True,
        }

        if photos:
            best_photo = photos[-1]
            photo_file_id = best_photo["file_id"]
            req_id = secrets.token_hex(4)

            pending_approvals[req_id] = {
                "user_id": chat_id,
                "method_label": req_state["method_label"],
                "days": req_state["days"],
            }
            req_state["awaiting_receipt"] = False
            user_requests[chat_id] = req_state

            caption = (
                f"🧾 <b>Yeni Ödəniş Çeki</b>\n"
                f"🆔 Müraciət ID: <code>{req_id}</code>\n"
                f"👤 İstifadəçi: <b>{full_name}</b> ({username})\n"
                f"🆔 İstifadəçi ID: <code>{chat_id}</code>\n"
                f"📌 Seçilən üsul / paket: <b>{req_state['method_label']}</b>"
            )
            send_photo_with_buttons(ADMIN_CHAT_ID, photo_file_id, caption, req_id)
            send_message(
                chat_id,
                "Çek şəkliniz qəbul edildi və adminə göndərildi ✅\n"
                "Admin yoxladıqdan sonra icazə verilərsə hash kod göndəriləcək."
            )
        else:
            send_message(
                chat_id,
                f"⚠️ <b>{req_state['method_label']}</b> müraciəti üçün zəhmət olmasa <b>çek şəklini</b> göndərin."
            )

    return {"ok": True}


setup_webhook()

if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    app.run(host="0.0.0.0", port=port)
