// Telegram reminders. Run after fetch.mjs so data.json is fresh.
//   node scripts/remind.mjs            daily check: nudges only if a box is still empty
//   node scripts/remind.mjs --weekly   LinkedIn check: nudges only if this week has no post
//   node scripts/remind.mjs --kickoff  1 January morning: start-of-year message
//   --test      send even if everything is done (and outside the year)
//   --dry-run   print the message instead of sending it
//   --chat-id   print the chat id of whoever messaged the bot (for setup)
import { readFile } from "node:fs/promises";
import { makeDayKey, addDays, mondayOf, fmt, timeLeft } from "./dates.mjs";
import { telegram, send } from "./telegram.mjs";

const args = new Set(process.argv.slice(2));
const root = new URL("../", import.meta.url);
const config = JSON.parse(await readFile(new URL("config.json", root), "utf8"));
const data = JSON.parse(await readFile(new URL("data.json", root), "utf8"));

if (!process.env.TELEGRAM_BOT_TOKEN) {
  console.error("TELEGRAM_BOT_TOKEN is not set");
  process.exit(1);
}

if (args.has("--chat-id")) {
  const updates = await telegram("getUpdates", { timeout: 0 });
  const chats = new Map(updates.filter((u) => u.message).map((u) => [u.message.chat.id, u.message.chat.first_name ?? u.message.chat.title]));
  if (!chats.size) console.log("No messages yet. Send your bot any message on Telegram, then run this again.");
  for (const [id, name] of chats) console.log(`chat id ${id}  (${name})`);
  process.exit(0);
}
if (!process.env.TELEGRAM_CHAT_ID) {
  console.error("TELEGRAM_CHAT_ID is not set");
  process.exit(1);
}

const YEAR = String(config.year);
const test = args.has("--test");
const today = makeDayKey(config.timezone)(new Date());
if (!today.startsWith(YEAR) && !test) {
  console.log(`${today} is outside ${YEAR}, no reminder`);
  process.exit(0);
}

const ghCount = (d) => data.github?.days?.[d] ?? 0;
const lcList = (d) => data.leetcode?.solved?.[d] ?? [];
const both = (d) => ghCount(d) > 0 && lcList(d).length > 0;
const site = config.site_url ? `\n${config.site_url}` : "";

let text;
if (args.has("--kickoff")) {
  if (today !== `${YEAR}-01-01` && !test) {
    console.log("Kickoff only goes out on 1 January");
    process.exit(0);
  }
  text = [
    `Day 1 of ${YEAR}. The calendar is blank.`,
    "Today: one commit and one LeetCode problem. Do both and today gets the first X.",
    "And one LinkedIn post by Sunday.",
    "I'll check in at 9 PM if a box is still empty.",
  ].join("\n\n") + site;
} else if (args.has("--weekly")) {
  const week = mondayOf(today);
  const post = data.linkedin?.posts?.[week];
  if (post && !test) {
    console.log("LinkedIn post already logged this week");
    process.exit(0);
  }
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i)).filter((d) => d <= today);
  const solvedCount = days.reduce((n, d) => n + lcList(d).length, 0);
  text = [
    post ? `LinkedIn post logged this week: ${post.url}` : "No LinkedIn post logged for this week yet.",
    `This week so far: commits on ${days.filter((d) => ghCount(d)).length} of ${days.length} days, ${solvedCount} problem${solvedCount === 1 ? "" : "s"} solved, ${days.filter(both).length} full days.`,
    "Pick one real moment from the week, post it, then send me the link and I'll log it.",
  ].join("\n\n") + (site ? `\n\nThis week's image is on the site:${site}` : "");
} else {
  if (both(today) && !test) {
    console.log("Both done today, no reminder");
    process.exit(0);
  }
  let run = 0;
  for (let d = addDays(today, -1); d.startsWith(YEAR) && both(d); d = addDays(d, -1)) run++;
  const { hour, h, m } = timeLeft(config.timezone);
  const gh = ghCount(today), lc = lcList(today);
  text = [
    `${hour >= 22 ? "Last call. " : ""}${h}h ${String(m).padStart(2, "0")}m left today (${fmt(today, { weekday: "long", day: "numeric", month: "short" })}).`,
    "",
    gh ? `✅ Commit: ${gh} contribution${gh === 1 ? "" : "s"}` : "❌ Commit: nothing yet",
    lc.length ? `✅ LeetCode: ${lc.map((p) => p.title).join(", ")}` : "❌ LeetCode: not yet",
    "",
    run ? `Your ${run}-day run ends at midnight if you skip.` : "No run going yet. Tonight can be day 1.",
  ].join("\n") + site;
}

if (args.has("--dry-run")) console.log(text);
else {
  await send(text);
  console.log("Reminder sent");
}
