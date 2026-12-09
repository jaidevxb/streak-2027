{
(async () => {
  const $ = (id) => document.getElementById(id);
  const DEMO = new URLSearchParams(location.search).has("demo");

  const [config, rawData] = await Promise.all([
    fetch("config.json", { cache: "no-store" }).then((r) => r.json()),
    fetch("data.json", { cache: "no-store" }).then((r) => r.json()).catch(() => ({})),
  ]);

  const YEAR = Number(config.year);
  const TZ = config.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const FIRST = `${YEAR}-01-01`;
  const LAST = `${YEAR}-12-31`;

  // ---------- dates (YYYY-MM-DD strings, handled as UTC) ----------
  const dayKey = (date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  const toUTC = (key) => new Date(key + "T00:00:00Z");
  const addDays = (key, n) => {
    const d = toUTC(key);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const fmt = (key, opts) => toUTC(key).toLocaleDateString("en-GB", { timeZone: "UTC", ...opts });

  const allDays = [];
  for (let d = FIRST; d <= LAST; d = addDays(d, 1)) allDays.push(d);

  const today = DEMO ? `${YEAR}-08-14` : dayKey(new Date());
  const beforeYear = today < FIRST;
  const afterYear = today > LAST;
  const live = !beforeYear && !afterYear;
  const effToday = afterYear ? LAST : today;

  // ---------- data ----------
  const data = DEMO ? demoData(effToday) : rawData;
  const ghDays = data.github?.days ?? {};
  const solved = data.leetcode?.solved ?? {};
  const difficulty = data.leetcode?.difficulty ?? {};
  const ghCount = (d) => ghDays[d] ?? 0;
  const lcList = (d) => solved[d] ?? [];
  const gh = (d) => ghCount(d) > 0;
  const lc = (d) => lcList(d).length > 0;
  const both = (d) => gh(d) && lc(d);

  const elapsed = beforeYear ? [] : allDays.filter((d) => d <= effToday);
  const past = elapsed.filter((d) => d !== today);

  function streaks(done) {
    let best = 0, run = 0;
    for (const d of elapsed) best = Math.max(best, (run = done(d) ? run + 1 : 0));
    let i = elapsed.length - 1, cur = 0;
    if (i >= 0 && elapsed[i] === today && !done(today)) i--; // today isn't over yet
    while (i >= 0 && done(elapsed[i])) { cur++; i--; }
    return { cur, best, days: elapsed.filter(done).length };
  }
  const S = { both: streaks(both), gh: streaks(gh), lc: streaks(lc) };
  const missed = past.filter((d) => !both(d)).length;
  const solves = Object.entries(solved)
    .flatMap(([date, list]) => list.map((p) => ({ ...p, date })))
    .sort((a, b) => b.time - a.time);

  const plural = (n, w) => `${n.toLocaleString("en-IN")} ${w}${n === 1 ? "" : "s"}`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // ---------- header ----------
  $("year").textContent = YEAR;
  document.title = `Streak ${YEAR}`;

  if (beforeYear) {
    const n = Math.round((toUTC(FIRST) - toUTC(today)) / 864e5);
    $("streak").innerHTML = `<div class="n">${n}</div><p>${n === 1 ? "day" : "days"} until it starts. <a href="?demo" style="color:inherit">See it filled in</a></p>`;
  } else if (afterYear) {
    $("streak").innerHTML = `<div class="n">${S.both.days}</div><p>full days in ${YEAR}. Longest run <b>${S.both.best}</b>.</p>`;
  } else {
    $("streak").innerHTML = `<div class="n${S.both.cur ? "" : " red"}">${S.both.cur}</div>
      <p>${S.both.cur === 1 ? "day" : "days"} in a row with both done. Best run <b>${S.both.best}</b>.</p>`;
  }

  const tick = `<svg viewBox="0 0 26 26"><path pathLength="1" class="tk" d="M4 14 L10 21 L24 3" /></svg>`;
  function setToday(id, n, doneText, todoText) {
    const li = $(id);
    li.className = !live ? "" : n ? "done" : "todo";
    li.querySelector(".box").innerHTML = live && n ? tick : "";
    li.querySelector(".v").textContent = !live ? "" : n ? doneText : todoText;
  }
  $("today-date").textContent = live
    ? fmt(today, { weekday: "long", day: "numeric", month: "long" })
    : beforeYear
      ? `Starts ${fmt(FIRST, { weekday: "long", day: "numeric", month: "long" })}`
      : `${YEAR} is over`;
  setToday("t-gh", ghCount(today), plural(ghCount(today), "contribution"), "not yet");
  setToday("t-lc", lcList(today).length, lcList(today).map((p) => p.title).join(", "), "not yet");

  function renderLeft() {
    const el = $("left");
    if (!live) return (el.textContent = "");
    if (both(today)) return (el.innerHTML = "Both done. Today gets its X.");
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(new Date())
        .map((x) => [x.type, Number(x.value)])
    );
    const left = 1440 - (p.hour * 60 + p.minute);
    el.innerHTML = `<b>${Math.floor(left / 60)}h ${String(left % 60).padStart(2, "0")}m</b> left today`;
  }

  // ---------- calendar ----------
  function rng(seed) {
    let s = seed % 2147483647 || 1;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  }
  // a slightly wobbly marker stroke between two corners of a 40x40 cell
  function stroke(x1, y1, x2, y2, r) {
    const j = () => (r() - 0.5) * 3.5;
    const mx = (x1 + x2) / 2 + (r() - 0.5) * 7, my = (y1 + y2) / 2 + (r() - 0.5) * 7;
    return `M${(x1 + j()).toFixed(1)} ${(y1 + j()).toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${(x2 + j()).toFixed(1)} ${(y2 + j()).toFixed(1)}`;
  }
  const RING = "M7 24 C3 10 22 3 33 9 C41 14 38 32 24 36 C12 39 4 31 6 20";

  function renderCalendar() {
    let n = 0; // stroke counter for the draw-in stagger
    const delay = () => `--t:${Math.min(n++ * 0.004, 1.4).toFixed(3)}s`;
    const html = [];
    for (let m = 0; m < 12; m++) {
      const days = allDays.filter((d) => Number(d.slice(5, 7)) === m + 1);
      const lead = (toUTC(days[0]).getUTCDay() + 6) % 7; // Monday first
      const done = days.filter((d) => d <= effToday && !beforeYear);
      const count = done.length ? `<small>${done.filter(both).length}/${done.length}</small>` : "";
      const cells = days.map((d) => {
        const r = rng(Number(d.replaceAll("-", "")));
        const future = beforeYear || d > effToday;
        const dow = (toUTC(d).getUTCDay() + 6) % 7;
        const cls = ["day", future && "future", dow > 4 && "weekend", past.includes(d) && !both(d) && "missed"].filter(Boolean).join(" ");
        let svg = "";
        if (!future && gh(d)) svg += `<path pathLength="1" class="mk" style="${delay()}" d="${stroke(13, 34, 35, 12, r)}"/>`;
        if (!future && lc(d)) svg += `<path pathLength="1" class="mk" style="${delay()}" d="${stroke(13, 12, 35, 34, r)}"/>`;
        if (d === today && live) svg += `<path class="ring" d="${RING}"/>`;
        const tip = future ? fmt(d, { weekday: "short", day: "numeric", month: "short" }) : dayTip(d);
        return `<div class="${cls}" data-tip="${esc(tip)}"><span class="d">${Number(d.slice(8))}</span>${svg ? `<svg viewBox="0 0 40 40">${svg}</svg>` : ""}</div>`;
      });
      html.push(`<section class="month${done.length ? "" : " ahead"}">
        <h3>${fmt(days[0], { month: "long" })}${count}</h3>
        <div class="grid">${["M", "T", "W", "T", "F", "S", "S"].map((x) => `<span class="dow">${x}</span>`).join("")}${'<div class="day pad"></div>'.repeat(lead)}${cells.join("")}</div>
      </section>`);
    }
    $("cal").innerHTML = html.join("");
  }

  function dayTip(d) {
    const lines = [fmt(d, { weekday: "long", day: "numeric", month: "long" })];
    lines.push(gh(d) ? `Commit: ${plural(ghCount(d), "contribution")}` : "Commit: none");
    lines.push(lc(d) ? `LeetCode: ${lcList(d).map((p) => p.title).join(", ")}` : "LeetCode: none");
    return lines.join("\n");
  }

  // ---------- figures + tables ----------
  function renderFigures() {
    const f = (v, label) => `<div><b>${v.toLocaleString("en-IN")}</b><span>${label}</span></div>`;
    $("figures").innerHTML =
      f(S.both.days, "full days (X)") +
      f(S.gh.days, `commit days, best run ${S.gh.best}`) +
      f(S.lc.days, `problem days, best run ${S.lc.best}`) +
      f(missed, "days missed") +
      f(data.github?.total ?? 0, "contributions") +
      f(solves.length, "problems solved");
  }

  // ---------- intensity heatmaps (GitHub-style, Sunday-first weeks) ----------
  function renderHeatmaps() {
    const startDow = toUTC(FIRST).getUTCDay();
    const cols = Math.ceil((startDow + allDays.length) / 7);
    const months = allDays
      .map((d, i) => (d.endsWith("-01") ? `<span style="grid-column:${Math.floor((startDow + i) / 7) + 1}">${fmt(d, { month: "short" })}</span>` : ""))
      .join("");
    const build = (id, level, tip) => {
      const cells = allDays.map((d) => {
        const future = beforeYear || d > effToday;
        const cls = `c ${level(d)}${future ? " future" : ""}${d === today && live ? " now" : ""}`;
        return `<i class="${cls}" data-tip="${esc(tip(d))}"></i>`;
      });
      $(id).innerHTML = `<div class="months" style="--cols:${cols}">${months}</div>
        <div class="cells" style="--cols:${cols}">${'<i class="c pad"></i>'.repeat(startDow)}${cells.join("")}</div>`;
    };
    const day = (d) => fmt(d, { weekday: "short", day: "numeric", month: "short" });
    build(
      "hm-gh",
      (d) => { const n = ghCount(d); return `g${n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 9 ? 3 : 4}`; },
      (d) => `${plural(ghCount(d), "contribution")}, ${day(d)}`
    );
    build(
      "hm-lc",
      (d) => { const n = lcList(d).length; return n ? `r${Math.min(n, 4)}` : "g0"; },
      (d) => [`${plural(lcList(d).length, "problem")}, ${day(d)}`, ...lcList(d).map((p) => `${p.title} (${difficulty[p.slug] ?? "?"})`)].join("\n")
    );
  }

  function renderTables() {
    $("solves").innerHTML = solves.length
      ? solves
          .slice(0, 10)
          .map((p) => {
            const diff = difficulty[p.slug] ?? "";
            return `<tr><td>${fmt(p.date, { day: "numeric", month: "short" })}</td>
              <td><a href="https://leetcode.com/problems/${encodeURIComponent(p.slug)}/" target="_blank" rel="noopener">${esc(p.title)}</a></td>
              <td class="${esc(diff)}">${esc(diff)}</td></tr>`;
          })
          .join("")
      : `<tr><td class="empty" colspan="3">Your first ${YEAR} solve will show up here.</td></tr>`;

    const by = { Easy: 0, Medium: 0, Hard: 0 };
    for (const p of solves) if (difficulty[p.slug] in by) by[difficulty[p.slug]]++;
    const prof = data.leetcode?.profile;
    const all = { Easy: prof?.easy, Medium: prof?.medium, Hard: prof?.hard };
    const cell = (v) => (v == null ? "–" : v.toLocaleString("en-IN"));
    $("totals").innerHTML =
      `<tr><th></th><th style="text-align:right">${YEAR}</th><th style="text-align:right">All time</th></tr>` +
      Object.keys(by).map((k) => `<tr><th class="${k}">${k}</th><td>${cell(by[k])}</td><td>${cell(all[k])}</td></tr>`).join("") +
      `<tr><th>Total</th><td>${cell(solves.length)}</td><td>${cell(prof?.totalSolved)}</td></tr>` +
      (prof?.ranking ? `<tr><th>Global rank</th><td></td><td>${cell(prof.ranking)}</td></tr>` : "");
  }

  // ---------- sync line ----------
  const synced = $("synced");
  if (DEMO) synced.textContent = "Example data";
  else if (data.updatedAt) {
    const m = Math.round((Date.now() - new Date(data.updatedAt)) / 6e4);
    synced.textContent = `Updated ${m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`}`;
    synced.title = new Date(data.updatedAt).toLocaleString();
  } else synced.textContent = "Not synced yet";

  // ---------- tooltip ----------
  const tip = $("tip");
  document.addEventListener("mouseover", (e) => {
    const t = e.target.closest("[data-tip]");
    if (!t) return (tip.hidden = true);
    tip.textContent = t.dataset.tip;
    tip.hidden = false;
    const r = t.getBoundingClientRect(), w = tip.offsetWidth;
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
    tip.style.top = Math.max(8, r.top - tip.offsetHeight - 8) + "px";
  });
  document.addEventListener("scroll", () => (tip.hidden = true), true);

  // ---------- example data for ?demo ----------
  function demoData(until) {
    const r = rng(20270101);
    const probs = [["two-sum", "Two Sum", "Easy"], ["lru-cache", "LRU Cache", "Medium"], ["merge-k-sorted-lists", "Merge k Sorted Lists", "Hard"], ["number-of-islands", "Number of Islands", "Medium"], ["valid-parentheses", "Valid Parentheses", "Easy"], ["coin-change", "Coin Change", "Medium"], ["trapping-rain-water", "Trapping Rain Water", "Hard"], ["course-schedule", "Course Schedule", "Medium"], ["climbing-stairs", "Climbing Stairs", "Easy"]];
    const days = {}, s = {}, diffs = {};
    let total = 0;
    for (const d of allDays.filter((x) => x <= until)) {
      const run = d > addDays(until, -23);
      if (run || r() < 0.92) total += days[d] = 1 + Math.floor(r() * r() * 12);
      if ((run && d !== until) || r() < 0.85) {
        const [slug, title, diff] = probs[Math.floor(r() * probs.length)];
        diffs[slug] = diff;
        s[d] = [{ slug, title, time: toUTC(d) / 1000 + 50000 }];
      }
    }
    return { github: { days, total }, leetcode: { solved: s, difficulty: diffs, profile: { totalSolved: 412, easy: 160, medium: 210, hard: 42, ranking: 184220 } } };
  }

  renderCalendar();
  renderFigures();
  renderHeatmaps();
  renderTables();
  renderLeft();
  setInterval(renderLeft, 30_000);
})();
}
