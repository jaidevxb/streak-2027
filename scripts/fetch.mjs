// Pulls GitHub contributions + LeetCode accepted submissions into data.json.
// Runs in GitHub Actions every couple of hours; also runnable locally:
//   GH_TOKEN=<token> node scripts/fetch.mjs
import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const config = JSON.parse(await readFile(new URL("config.json", root), "utf8"));
const dataFile = new URL("data.json", root);

let data = {};
try {
  data = JSON.parse(await readFile(dataFile, "utf8"));
} catch {}
data.github ??= { days: {}, total: 0 };
data.leetcode ??= { solved: {}, difficulty: {}, profile: null };
data.leetcode.solved ??= {};
data.leetcode.difficulty ??= {};

const before = JSON.stringify({ ...data, updatedAt: null });
const YEAR = String(config.year);
const isSet = (v) => v && !String(v).startsWith("YOUR_");

// YYYY-MM-DD in the configured timezone
const dayKey = (date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: config.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

let failures = 0;

// ---------- GitHub ----------
async function updateGitHub() {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!isSet(config.github_username)) return console.warn("github_username not set in config.json, skipping GitHub");
  if (!token) return console.warn("No GH_TOKEN/GITHUB_TOKEN in env, skipping GitHub");

  const query = `query($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount } }
        }
      }
    }
  }`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "streak-tracker",
    },
    body: JSON.stringify({
      query,
      variables: {
        login: config.github_username,
        from: `${YEAR}-01-01T00:00:00Z`,
        to: `${YEAR}-12-31T23:59:59Z`,
      },
    }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub: ${res.status} ${JSON.stringify(json.errors ?? json)}`);
  if (!json.data.user) throw new Error(`GitHub: user "${config.github_username}" not found`);

  const cal = json.data.user.contributionsCollection.contributionCalendar;
  const days = {};
  for (const week of cal.weeks)
    for (const d of week.contributionDays)
      if (d.date.startsWith(YEAR) && d.contributionCount > 0) days[d.date] = d.contributionCount;

  data.github = { days, total: cal.totalContributions };
  console.log(`GitHub: ${cal.totalContributions} contributions across ${Object.keys(days).length} days`);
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
  // accumulate them here run after run. Running every 2h covers 20+ solves/day.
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

  // Difficulty lookup, cached per problem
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

for (const [name, fn] of [["GitHub", updateGitHub], ["LeetCode", updateLeetCode]]) {
  try {
    await fn();
  } catch (err) {
    failures++;
    console.error(`${name} update failed (keeping previous data): ${err.message}`);
  }
}

// Only touch the file when something actually changed, so the bot doesn't
// commit every two hours for nothing.
if (JSON.stringify({ ...data, updatedAt: null }) !== before) {
  data.updatedAt = new Date().toISOString();
  await writeFile(dataFile, JSON.stringify(data, null, 2) + "\n");
  console.log("data.json updated");
} else {
  console.log("No changes");
}

if (failures === 2) process.exitCode = 1;
