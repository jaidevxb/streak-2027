// Pulls GitHub contributions + commit messages, LeetCode accepted submissions,
// and LinkedIn post links sent to the Telegram bot into data.json.
// Runs in GitHub Actions every 2 hours; also runnable locally:
//   GH_TOKEN=<token> node scripts/fetch.mjs
import { readFile, writeFile } from "node:fs/promises";
import { makeDayKey, addDays, mondayOf, fmt } from "./dates.mjs";
import { telegram, telegramReady, send } from "./telegram.mjs";

const root = new URL("../", import.meta.url);
const config = JSON.parse(await readFile(new URL("config.json", root), "utf8"));
const dataFile = new URL("data.json", root);

let data = {};
try {
  data = JSON.parse(await readFile(dataFile, "utf8"));
} catch {}
data.github ??= {};
data.github.days ??= {};
data.github.commits ??= {};
data.leetcode ??= {};
data.leetcode.solved ??= {};
data.leetcode.difficulty ??= {};
data.linkedin ??= {};
data.linkedin.posts ??= {};

const before = JSON.stringify({ ...data, updatedAt: null });
const YEAR = String(config.year);
const FIRST = `${YEAR}-01-01`;
const isSet = (v) => v && !String(v).startsWith("YOUR_");
const dayKey = makeDayKey(config.timezone);

// ---------- GitHub ----------
async function updateGitHub() {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const login = config.github_username;
  if (!isSet(login)) return console.warn("github_username not set in config.json, skipping GitHub");
  if (!token) return console.warn("No GH_TOKEN/GITHUB_TOKEN in env, skipping GitHub");
  const headers = { Authorization: `bearer ${token}`, "User-Agent": "streak-tracker" };

  const query = `query($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount } }
        }
        commitContributionsByRepository(maxRepositories: 100) {
          repository { nameWithOwner isPrivate }
          contributions(first: 1, orderBy: { field: OCCURRED_AT, direction: DESC }) { nodes { occurredAt } }
        }
      }
    }
  }`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { login, from: `${FIRST}T00:00:00Z`, to: `${YEAR}-12-31T23:59:59Z` } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub: ${res.status} ${JSON.stringify(json.errors ?? json)}`);
  if (!json.data.user) throw new Error(`GitHub: user "${login}" not found`);

  const coll = json.data.user.contributionsCollection;
  const days = {};
  for (const week of coll.contributionCalendar.weeks)
    for (const d of week.contributionDays)
      if (d.date.startsWith(YEAR) && d.contributionCount > 0) days[d.date] = d.contributionCount;
  data.github.days = days;
  data.github.total = coll.contributionCalendar.totalContributions;
  console.log(`GitHub: ${data.github.total} contributions across ${Object.keys(days).length} days`);

  // Commit messages, public repos only: the site is public, so private repo
  // names and messages never leave GitHub. Only recent days are re-checked.
  const commits = data.github.commits;
  const stored = Object.keys(commits).sort();
  const since = stored.length ? addDays(stored.at(-1), -2) : FIRST;
  let added = 0;
  for (const { repository: repo, contributions } of coll.commitContributionsByRepository) {
    if (repo.isPrivate) continue;
    const latest = contributions.nodes[0]?.occurredAt?.slice(0, 10);
    if (!latest || latest < addDays(since, -1)) continue;
    try {
      for (let page = 1; page <= 10; page++) {
        const url = `https://api.github.com/repos/${repo.nameWithOwner}/commits?author=${login}&since=${addDays(since, -1)}T00:00:00Z&per_page=100&page=${page}`;
        const r = await fetch(url, { headers: { ...headers, Accept: "application/vnd.github+json" } });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const list = await r.json();
        for (const c of list) {
          const date = dayKey(new Date(c.commit.author.date));
          if (!date.startsWith(YEAR)) continue;
          const day = (commits[date] ??= []);
          const sha = c.sha.slice(0, 7);
          if (day.some((x) => x.sha === sha)) continue;
          day.push({ repo: repo.nameWithOwner, sha, msg: c.commit.message.split("\n")[0].slice(0, 120), t: Date.parse(c.commit.author.date) / 1000 });
          day.sort((a, b) => a.t - b.t);
          added++;
        }
        if (list.length < 100) break;
      }
    } catch (err) {
      console.warn(`  commits for ${repo.nameWithOwner} skipped: ${err.message}`);
    }
  }
  console.log(`GitHub: ${added} new commit message(s) recorded`);
}

// ---------- LeetCode ----------
async function lc(query, variables) {
  const res = await fetch("https://leetcode.com/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Referer: "https://leetcode.com",
      "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`LeetCode HTTP ${res.status}`);
  const json = await res.json();
  if (json.errors) throw new Error(`LeetCode: ${JSON.stringify(json.errors)}`);
  return json.data;
}

async function updateLeetCode() {
  const username = config.leetcode_username;
  if (!isSet(username)) return console.warn("leetcode_username not set in config.json, skipping LeetCode");

  const { recentAcSubmissionList: recent, matchedUser } = await lc(
    `query($username: String!) {
      recentAcSubmissionList(username: $username, limit: 20) { title titleSlug timestamp }
      matchedUser(username: $username) {
        profile { ranking }
        submitStatsGlobal { acSubmissionNum { difficulty count } }
      }
    }`,
    { username }
  );
  if (!matchedUser) throw new Error(`LeetCode: user "${username}" not found`);

  // LeetCode only exposes the 20 most recent accepted submissions, so we
  // accumulate them run after run. Running every 2h covers 20+ solves a day.
  let added = 0;
  for (const sub of recent ?? []) {
    const ts = Number(sub.timestamp);
    const date = dayKey(new Date(ts * 1000));
    if (!date.startsWith(YEAR)) continue;
    const list = (data.leetcode.solved[date] ??= []);
    if (list.some((p) => p.slug === sub.titleSlug)) continue;
    list.push({ slug: sub.titleSlug, title: sub.title, time: ts });
    list.sort((a, b) => a.time - b.time);
    added++;
  }

  const slugs = new Set(Object.values(data.leetcode.solved).flat().map((p) => p.slug));
  for (const slug of slugs) {
    if (data.leetcode.difficulty[slug]) continue;
    const { question } = await lc(`query($slug: String!) { question(titleSlug: $slug) { difficulty } }`, { slug });
    if (question) data.leetcode.difficulty[slug] = question.difficulty;
  }

  const counts = Object.fromEntries(
    matchedUser.submitStatsGlobal.acSubmissionNum.map((x) => [x.difficulty.toLowerCase(), x.count])
  );
  data.leetcode.profile = {
    totalSolved: counts.all ?? 0,
    easy: counts.easy ?? 0,
    medium: counts.medium ?? 0,
    hard: counts.hard ?? 0,
    ranking: matchedUser.profile?.ranking ?? null,
  };
  console.log(`LeetCode: ${added} new solve(s) recorded, ${counts.all} solved all-time`);
}

// ---------- LinkedIn posts, logged by sending the link to the Telegram bot ----------
async function updateLinkedIn() {
  if (!telegramReady()) return console.warn("Telegram not configured, skipping LinkedIn log");
  data.telegram ??= { offset: 0 };
  const updates = await telegram("getUpdates", { offset: data.telegram.offset, timeout: 0, allowed_updates: ["message"] });
  let logged = 0;
  for (const u of updates) {
    data.telegram.offset = u.update_id + 1;
    const m = u.message;
    if (!m || String(m.chat.id) !== String(process.env.TELEGRAM_CHAT_ID)) continue;
    const url = (m.text ?? "").match(/https?:\/\/(?:[a-z]+\.)?linkedin\.com\/\S+/i)?.[0];
    if (!url) continue;
    const date = dayKey(new Date(m.date * 1000));
    if (!date.startsWith(YEAR)) {
      await send(`That link is from before ${YEAR}, so I didn't log it.`);
      continue;
    }
    const week = mondayOf(date);
    data.linkedin.posts[week] = { url: url.split("?")[0], date };
    logged++;
    const total = Object.keys(data.linkedin.posts).length;
    await send(`Logged your LinkedIn post for the week of ${fmt(week, { day: "numeric", month: "long" })}. That's ${total} week${total === 1 ? "" : "s"} with a post in ${YEAR}.`);
  }
  console.log(`LinkedIn: ${logged} post(s) logged from Telegram`);
}

let failures = 0;
for (const [name, fn] of [["GitHub", updateGitHub], ["LeetCode", updateLeetCode], ["LinkedIn", updateLinkedIn]]) {
  try {
    await fn();
  } catch (err) {
    failures++;
    console.error(`${name} update failed (keeping previous data): ${err.message}`);
  }
}

// Only touch the file when something changed, so the bot doesn't commit for nothing.
if (JSON.stringify({ ...data, updatedAt: null }) !== before) {
  data.updatedAt = new Date().toISOString();
  await writeFile(dataFile, JSON.stringify(data, null, 2) + "\n");
  console.log("data.json updated");
} else {
  console.log("No changes");
}

if (failures >= 2) process.exitCode = 1;
