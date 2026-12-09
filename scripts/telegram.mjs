// Tiny Telegram Bot API helper. Needs TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.
export const telegramReady = () => Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);

export async function telegram(method, body = {}) {
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description}`);
  return json.result;
}

export const send = (text) =>
  telegram("sendMessage", { chat_id: process.env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true });
