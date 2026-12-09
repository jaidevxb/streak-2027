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
  const mondayOf = (key) => addDays(key, -((toUTC(key).getUTCDay() + 6) % 7));
  const fmt = (key, opts) => toUTC(key).toLocaleDateString("en-GB", { timeZone: "UTC", ...opts });

  const allDays = [];
  for (let d = FIRST; d <= LAST; d = addDays(d, 1)) allDays.push(d);
  const weeks = [];
  for (let w = mondayOf(FIRST); w <= LAST; w = addDays(w, 7)) weeks.push(w);

  const today = DEMO ? `${YEAR}-08-14` : dayKey(new Date());
  const beforeYear = today < FIRST;
  const afterYear = today > LAST;
  const live = !beforeYear && !afterYear;
  const effToday = afterYear ? LAST : today;
  const thisWeek = mondayOf(effToday);

  // ---------- data ----------
  const data = DEMO ? demoData(effToday) : rawData;
  const ghDays = data.github?.days ?? {};
  const commitLog = data.github?.commits ?? {};
  const solved = data.leetcode?.solved ?? {};
  const difficulty = data.leetcode?.difficulty ?? {};
  const posts = data.linkedin?.posts ?? {};
  const ghCount = (d) => ghDays[d] ?? 0;
  const commitsOf = (d) => (commitLog[d] ?? []).filter((c) => !/^Merge (pull request|branch)/.test(c.msg));
  const lcList = (d) => solved[d] ?? [];
  const gh = (d) => ghCount(d) > 0;
  const lc = (d) => lcList(d).length > 0;
  const both = (d) => gh(d) && lc(d);
  const repoName = (r) => (r.split("/")[0].toLowerCase() === String(config.github_username).toLowerCase() ? r.split("/")[1] : r);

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
  const commits = Object.keys(commitLog)
    .flatMap((date) => commitsOf(date).map((c) => ({ ...c, date })))
    .sort((a, b) => b.t - a.t);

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

  const tick = `<svg viewBox="0 0 26 26"><path d="M4 14 L10 21 L24 3" /></svg>`;
  function setToday(id, done, doneText, todoText, urgent = true) {
    const li = $(id);
    li.className = !live ? "" : done ? "done" : urgent ? "todo" : "later";
    li.querySelector(".box").innerHTML = live && done ? tick : "";
    li.querySelector(".v").textContent = !live ? "" : done ? doneText : todoText;
  }
  $("today-date").textContent = live
    ? fmt(today, { weekday: "long", day: "numeric", month: "long" })
    : beforeYear
      ? `Starts ${fmt(FIRST, { weekday: "long", day: "numeric", month: "long" })}`
      : `${YEAR} is over`;
  setToday("t-gh", gh(today), plural(ghCount(today), "contribution"), "not yet");
  setToday("t-lc", lc(today), lcList(today).map((p) => p.title).join(", "), "not yet");
  const isSunday = toUTC(effToday).getUTCDay() === 0;
  setToday("t-li", Boolean(posts[thisWeek]), "posted", isSunday ? "due today" : "due Sunday", isSunday);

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

  // ---------- marker strokes ----------
  function rng(seed) {
    let s = seed % 2147483647 || 1;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  }
  // a slightly wobbly stroke between two points, as [x1, y1, cx, cy, x2, y2] in a 40x40 box
  function strokePts(x1, y1, x2, y2, r) {
    const j = () => (r() - 0.5) * 3.5;
    const cx = (x1 + x2) / 2 + (r() - 0.5) * 7, cy = (y1 + y2) / 2 + (r() - 0.5) * 7;
    return [x1 + j(), y1 + j(), cx, cy, x2 + j(), y2 + j()];
  }
  const svgStroke = (p) => `M${p[0].toFixed(1)} ${p[1].toFixed(1)} Q${p[2].toFixed(1)} ${p[3].toFixed(1)} ${p[4].toFixed(1)} ${p[5].toFixed(1)}`;
  const dayRng = (d) => rng(Number(d.replaceAll("-", "")));
  const SLASH = [13, 34, 35, 12], BACK = [13, 12, 35, 34];
  const RING = "M7 24 C3 10 22 3 33 9 C41 14 38 32 24 36 C12 39 4 31 6 20";

  // ---------- calendar ----------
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
        const r = dayRng(d);
        const future = beforeYear || d > effToday;
        const dow = (toUTC(d).getUTCDay() + 6) % 7;
        const cls = ["day", future && "future", dow > 4 && "weekend"].filter(Boolean).join(" ");
        let svg = "";
        if (!future && gh(d)) svg += `<path pathLength="1" class="mk" style="${delay()}" d="${svgStroke(strokePts(...SLASH, r))}"/>`;
        if (!future && lc(d)) svg += `<path pathLength="1" class="mk" style="${delay()}" d="${svgStroke(strokePts(...BACK, r))}"/>`;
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

  function commitLines(d) {
    const list = commitsOf(d);
    const shown = list.slice(-4).map((c) => `   ${repoName(c.repo)}: ${c.msg}`);
    if (list.length > 4) shown.unshift(`   +${list.length - 4} earlier`);
    return shown;
  }
  function dayTip(d) {
    return [
      fmt(d, { weekday: "long", day: "numeric", month: "long" }),
      gh(d) ? `Commit: ${plural(ghCount(d), "contribution")}` : "Commit: none",
      ...commitLines(d),
      lc(d) ? `LeetCode: ${lcList(d).map((p) => p.title).join(", ")}` : "LeetCode: none",
    ].join("\n");
  }

  // ---------- figures ----------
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

  // ---------- weekly LinkedIn ----------
  function renderWeekly() {
    const due = weeks.filter((w) => !beforeYear && addDays(w, 6) < effToday); // weeks already over
    const posted = weeks.filter((w) => posts[w]).length;
    $("li-count").textContent = beforeYear
      ? `${weeks.length} weeks in ${YEAR}`
      : `${posted} of ${due.length + (weeks.includes(thisWeek) && !afterYear ? 1 : 0)} weeks so far`;
    $("weeks").innerHTML = weeks
      .map((w, i) => {
        const p = posts[w];
        const range = `${fmt(w, { day: "numeric", month: "short" })} to ${fmt(addDays(w, 6), { day: "numeric", month: "short" })}`;
        const state = p ? "posted" : due.includes(w) ? "missed" : w === thisWeek && live ? "now" : "future";
        const tip = `Week ${i + 1}, ${range}\n${p ? "Posted. Click to open." : state === "missed" ? "No post" : state === "now" ? "This week, not posted yet" : "Coming up"}`;
        const inner = p ? `<svg viewBox="0 0 26 26"><path d="M4 14 L10 21 L24 3" /></svg>` : "";
        return p
          ? `<a class="wk ${state}" href="${esc(p.url)}" target="_blank" rel="noopener" data-tip="${esc(tip)}">${inner}</a>`
          : `<span class="wk ${state}" data-tip="${esc(tip)}"></span>`;
      })
      .join("");
    $("dl-this").onclick = () => downloadWeek(thisWeek);
    $("dl-last").onclick = () => downloadWeek(addDays(thisWeek, -7));
    $("dl-last").disabled = addDays(thisWeek, -7) < mondayOf(FIRST);
  }

  // A 1200x1200 picture of one week, for the LinkedIn post
  async function downloadWeek(week) {
    await Promise.all(["900", "800", "600", "400"].map((w) => document.fonts.load(`${w} 40px Archivo`)));
    const W = 1200, M = 80, INK = "#111111", GREY = "#7a7a7a", RULE = "#e4e4e4", RED = "#e3261c";
    const cv = document.createElement("canvas");
    cv.width = cv.height = W;
    const g = cv.getContext("2d");
    const font = (weight, size, stretch = "normal") => {
      g.font = `${weight} ${size}px Archivo, sans-serif`;
      if ("fontStretch" in g) g.fontStretch = stretch;
    };
    const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
    const counted = days.filter((d) => d >= FIRST && d <= effToday && !beforeYear);
    const wkNo = weeks.indexOf(week) + 1;

    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, W, W);
    g.fillStyle = INK;
    g.textBaseline = "alphabetic";

    font(900, 150, "extra-condensed");
    g.fillText(String(YEAR), M - 4, M + 120);
    g.textAlign = "right";
    font(800, 72, "condensed");
    g.fillText(`Week ${wkNo}`, W - M, M + 70);
    font(400, 30);
    g.fillStyle = GREY;
    g.fillText(`${fmt(days[0], { day: "numeric", month: "long" })} to ${fmt(days[6], { day: "numeric", month: "long" })}`, W - M, M + 118);
    g.textAlign = "left";
    g.fillStyle = INK;
    g.fillRect(M, 250, W - 2 * M, 6);

    // the week, crossed off
    const gap = 14, cell = (W - 2 * M - gap * 6) / 7, top = 330;
    days.forEach((d, i) => {
      const x = M + i * (cell + gap);
      font(600, 26);
      g.fillStyle = GREY;
      g.fillText(fmt(d, { weekday: "short" }), x, top - 16);
      g.fillStyle = RULE;
      g.fillRect(x, top, cell, 2);
      font(500, 26);
      g.fillStyle = d >= FIRST && d <= LAST ? INK : RULE;
      g.fillText(String(Number(d.slice(8))), x + 6, top + 34);
      if (!counted.includes(d)) return;
      const r = dayRng(d), s = cell / 40;
      g.strokeStyle = RED;
      g.lineWidth = 11;
      g.lineCap = "round";
      for (const [on, pts] of [[gh(d), SLASH], [lc(d), BACK]]) {
        if (!on) continue;
        const p = strokePts(...pts, r).map((v, k) => v * s + (k % 2 ? top : x));
        g.beginPath();
        g.moveTo(p[0], p[1]);
        g.quadraticCurveTo(p[2], p[3], p[4], p[5]);
        g.stroke();
      }
    });

    // numbers
    const weekSolves = days.flatMap((d) => lcList(d).map((p) => ({ ...p, d })));
    const stats = [
      [`${counted.filter(both).length}/${counted.length || 7}`, "full days"],
      [String(counted.filter(gh).length), "days with commits"],
      [String(weekSolves.length), weekSolves.length === 1 ? "problem solved" : "problems solved"],
      [String(S.both.cur), "day run right now"],
    ];
    const colW = (W - 2 * M) / 4;
    stats.forEach(([v, label], i) => {
      const x = M + i * colW;
      font(800, 96, "condensed");
      g.fillStyle = i === 3 && week === thisWeek ? RED : INK;
      g.fillText(v, x, 640);
      font(400, 26);
      g.fillStyle = GREY;
      g.fillText(label, x, 682);
    });
    g.fillStyle = RULE;
    g.fillRect(M, 730, W - 2 * M, 2);

    // what got done
    let y = 790;
    font(700, 28);
    g.fillStyle = INK;
    g.fillText("Solved", M, y);
    g.fillText("Worked on", M + (W - 2 * M) / 2 + 20, y);
    font(400, 28);
    weekSolves.slice(0, 6).forEach((p, i) => {
      g.fillStyle = INK;
      g.fillText(clip(g, p.title, (W - 2 * M) / 2 - 150), M, y + 50 + i * 44);
      const diff = difficulty[p.slug];
      if (diff) {
        g.fillStyle = { Easy: "#0f8a6e", Medium: "#b86e00", Hard: "#c4122f" }[diff];
        g.textAlign = "right";
        g.fillText(diff, M + (W - 2 * M) / 2 - 20, y + 50 + i * 44);
        g.textAlign = "left";
      }
    });
    if (!weekSolves.length) { g.fillStyle = GREY; g.fillText("Nothing logged", M, y + 50); }
    const repos = [...new Set(days.flatMap((d) => commitsOf(d).map((c) => repoName(c.repo))))];
    g.fillStyle = repos.length ? INK : GREY;
    (repos.length ? repos.slice(0, 6) : ["Private repos only"]).forEach((name, i) =>
      g.fillText(clip(g, name, (W - 2 * M) / 2 - 20), M + (W - 2 * M) / 2 + 20, y + 50 + i * 44)
    );

    // footer
    font(400, 24);
    g.fillStyle = GREY;
    g.fillText(config.site_url || `github.com/${config.github_username}`, M, W - M + 10);
    g.textAlign = "right";
    g.fillText("One commit and one LeetCode problem, every day.", W - M, W - M + 10);

    cv.toBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `streak-${YEAR}-week-${wkNo}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }, "image/png");
  }
  function clip(g, text, max) {
    if (g.measureText(text).width <= max) return text;
    while (text.length && g.measureText(text + "…").width > max) text = text.slice(0, -1);
    return text + "…";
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
      (d) => [`${plural(ghCount(d), "contribution")}, ${day(d)}`, ...commitLines(d)].join("\n")
    );
    build(
      "hm-lc",
      (d) => { const n = lcList(d).length; return n ? `r${Math.min(n, 4)}` : "g0"; },
      (d) => [`${plural(lcList(d).length, "problem")}, ${day(d)}`, ...lcList(d).map((p) => `   ${p.title} (${difficulty[p.slug] ?? "?"})`)].join("\n")
    );
  }

  // ---------- tables ----------
  function renderTables() {
    const short = (d) => fmt(d, { day: "numeric", month: "short" });
    $("commits").innerHTML = commits.length
      ? commits
          .slice(0, 10)
          .map((c) => `<tr><td>${short(c.date)}</td>
            <td><a href="https://github.com/${esc(c.repo)}/commit/${esc(c.sha)}" target="_blank" rel="noopener" title="${esc(c.msg)}">${esc(c.msg)}</a></td>
            <td>${esc(repoName(c.repo))}</td></tr>`)
          .join("")
      : `<tr><td class="empty" colspan="3">Commits to public repos show up here. Private ones only count.</td></tr>`;

    $("solves").innerHTML = solves.length
      ? solves
          .slice(0, 10)
          .map((p) => {
            const diff = difficulty[p.slug] ?? "";
            return `<tr><td>${short(p.date)}</td>
              <td><a href="https://leetcode.com/problems/${encodeURIComponent(p.slug)}/" target="_blank" rel="noopener" title="${esc(p.title)}">${esc(p.title)}</a></td>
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
    const msgs = [["example/notes-app", "Add search to the notes list"], ["example/notes-app", "Fix crash when a note is empty"], ["example/portfolio", "Write the projects section"], ["example/notes-app", "Sync notes offline"], ["example/dsa-practice", "Add sliding window solutions"]];
    const days = {}, s = {}, diffs = {}, commits = {}, postsOut = {};
    let total = 0;
    for (const d of allDays.filter((x) => x <= until)) {
      const run = d > addDays(until, -23);
      if (run || r() < 0.92) {
        total += days[d] = 1 + Math.floor(r() * r() * 12);
        const [repo, msg] = msgs[Math.floor(r() * msgs.length)];
        commits[d] = [{ repo, sha: Math.floor(r() * 1e7).toString(16), msg, t: toUTC(d) / 1000 + 40000 }];
      }
      if ((run && d !== until) || r() < 0.85) {
        const [slug, title, diff] = probs[Math.floor(r() * probs.length)];
        diffs[slug] = diff;
        s[d] = [{ slug, title, time: toUTC(d) / 1000 + 50000 }];
      }
    }
    for (const w of weeks) if (addDays(w, 6) < until && r() < 0.8) postsOut[w] = { url: "https://www.linkedin.com/", date: addDays(w, 6) };
    return {
      github: { days, total, commits },
      leetcode: { solved: s, difficulty: diffs, profile: { totalSolved: 412, easy: 160, medium: 210, hard: 42, ranking: 184220 } },
      linkedin: { posts: postsOut },
    };
  }

  renderCalendar();
  renderFigures();
  renderWeekly();
  renderHeatmaps();
  renderTables();
  renderLeft();
  setInterval(renderLeft, 30_000);
})();
}
