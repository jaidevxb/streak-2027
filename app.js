(async function () {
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

  // ---------- dates ----------
  const dayKey = (date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  const toUTC = (key) => new Date(key + "T00:00:00Z");
  const addDays = (key, n) => {
    const d = toUTC(key);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const fmtDay = (key, opts = { weekday: "short", month: "short", day: "numeric" }) =>
    toUTC(key).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

  const allDays = [];
  for (let d = FIRST; d <= LAST; d = addDays(d, 1)) allDays.push(d);

  const today = DEMO ? `${YEAR}-08-15` : dayKey(new Date());
  const beforeYear = today < FIRST;
  const afterYear = today > LAST;
  const effToday = afterYear ? LAST : today;
  const live = !beforeYear && !afterYear;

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
  const past = elapsed.filter((d) => d !== today); // days that are already over

  function streaks(done) {
    let best = 0, run = 0;
    for (const d of elapsed) best = Math.max(best, (run = done(d) ? run + 1 : 0));
    // if today isn't done yet, the streak is still alive from yesterday
    let i = elapsed.length - 1, cur = 0;
    if (i >= 0 && elapsed[i] === today && !done(today)) i--;
    while (i >= 0 && done(elapsed[i])) { cur++; i--; }
    return { cur, best, days: elapsed.filter(done).length };
  }
  const S = { both: streaks(both), gh: streaks(gh), lc: streaks(lc) };
  const missed = past.filter((d) => !both(d)).length;
  const solves = Object.entries(solved)
    .flatMap(([date, list]) => list.map((p) => ({ ...p, date })))
    .sort((a, b) => b.time - a.time);

  const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;
  const dayTip = (d) =>
    `${fmtDay(d)}\n${gh(d) ? "✓" : "✗"} ${plural(ghCount(d), "contribution")}\n${lc(d) ? "✓" : "✗"} ${plural(lcList(d).length, "problem")}` +
    lcList(d).map((p) => `\n   ${p.title}`).join("");
  const splitClass = (d) => (both(d) ? "s-both" : gh(d) ? "s-gh" : lc(d) ? "s-lc" : "");

  // ---------- theme ----------
  const THEMES = {
    midnight: ["#3fb950", "#ffa116"],
    paper: ["#2f9e44", "#f76707"],
    ocean: ["#38bdf8", "#a78bfa"],
    sakura: ["#f472b6", "#fcd34d"],
    mono: ["#ffffff", "#a3e635"],
  };
  const saved = (() => { try { return localStorage.getItem("theme"); } catch { return null; } })();
  const setTheme = (name, persist) => {
    if (!THEMES[name]) name = "midnight";
    document.documentElement.dataset.theme = name;
    if (persist) try { localStorage.setItem("theme", name); } catch {}
    document.querySelectorAll("#themes button").forEach((b) => b.classList.toggle("on", b.dataset.name === name));
  };
  $("themes").innerHTML = Object.entries(THEMES)
    .map(([name, [a, b]]) => `<button data-name="${name}" title="${name}" style="--a:${a};--b:${b}"></button>`)
    .join("");
  $("themes").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) setTheme(b.dataset.name, true);
  });
  setTheme(new URLSearchParams(location.search).get("theme") || saved || config.theme);

  // ---------- top ----------
  $("year").textContent = YEAR;
  document.title = `Streak ${YEAR}`;
  const synced = $("synced");
  if (DEMO) synced.textContent = "demo data";
  else if (data.updatedAt) {
    synced.textContent = `synced ${ago(new Date(data.updatedAt))}`;
    synced.title = new Date(data.updatedAt).toLocaleString();
  } else synced.textContent = "not synced yet";

  // ---------- hero ----------
  function renderHero() {
    if (beforeYear) {
      const n = Math.round((toUTC(FIRST) - toUTC(today)) / 864e5);
      $("eyebrow").textContent = "COUNTDOWN";
      $("hero-num").textContent = n;
      $("hero-caption").innerHTML = `days until ${YEAR}. <a href="?demo" style="color:inherit">Preview the board →</a>`;
    } else if (afterYear) {
      $("eyebrow").textContent = `${YEAR} · FINAL`;
      $("hero-num").textContent = S.both.days;
      $("hero-caption").innerHTML = `perfect days · best streak <b>${S.both.best}</b>`;
    } else {
      $("eyebrow").textContent = `DAY ${elapsed.length} OF ${allDays.length}`;
      $("hero-num").textContent = S.both.cur;
      $("hero-caption").innerHTML =
        `day streak · best <b>${S.both.best}</b> · missed <b>${missed}</b>`;
    }

    // this week, Monday → Sunday
    const week = $("week");
    if (!live) week.hidden = true;
    else {
      const monday = addDays(today, -((toUTC(today).getUTCDay() + 6) % 7));
      week.innerHTML = Array.from({ length: 7 }, (_, i) => {
        const d = addDays(monday, i);
        const inYear = d >= FIRST && d <= LAST;
        const cls = d > today || !inYear ? "future" : `${splitClass(d)}${d === today ? " today" : !both(d) ? " missed" : ""}`;
        return `<div class="d${d === today ? " is-today" : ""}">
          <i class="c ${cls}" ${inYear ? `data-tip="${esc(dayTip(d))}"` : ""}></i>
          <span>${fmtDay(d, { weekday: "narrow" })}</span></div>`;
      }).join("");
    }

    // today's two checks
    setStatus("gh", ghCount(today), (n) => plural(n, "contribution"), () => "Push something real.");
    setStatus("lc", lcList(today).length, (n) => `${n} solved`, () => "Even an easy one counts.",
      () => lcList(today).map((p) => p.title).join(", "));
  }

  function setStatus(key, n, doneText, pendingSub, doneSub = () => "") {
    const el = $(`st-${key}`);
    if (!live) {
      el.className = "status idle";
      $(`st-${key}-value`).textContent = beforeYear ? "Starts Jan 1" : "Year over";
      $(`st-${key}-sub`).textContent = "";
      $(`st-${key}-mark`).textContent = "";
      return;
    }
    el.className = `status ${n ? "done" : "pending"}`;
    $(`st-${key}-value`).textContent = n ? doneText(n) : "Not yet";
    $(`st-${key}-sub`).textContent = n ? doneSub() : pendingSub();
    $(`st-${key}-mark`).textContent = n ? "✓" : "";
  }

  function renderClock() {
    const clock = $("clock");
    if (!live) return (clock.textContent = "");
    if (both(today)) {
      clock.className = "clock win";
      clock.innerHTML = `<b>Done for today.</b> See you tomorrow.`;
      return;
    }
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
        .formatToParts(new Date())
        .map((x) => [x.type, Number(x.value)])
    );
    const left = 86400 - (p.hour * 3600 + p.minute * 60 + p.second);
    clock.className = "clock";
    clock.innerHTML = `<b>${Math.floor(left / 3600)}h ${String(Math.floor((left % 3600) / 60)).padStart(2, "0")}m</b> left today`;
  }

  // ---------- board ----------
  const startDow = toUTC(FIRST).getUTCDay(); // Sunday-first, like GitHub
  const cols = Math.ceil((startDow + allDays.length) / 7);
  const ghLevel = (n) => (n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 9 ? 3 : 4);

  const MODES = {
    both: {
      legend: `<span><i class="c s-gh"></i>commit</span><span><i class="c s-lc"></i>problem</span><span><i class="c s-both"></i>both</span>`,
      cell: (d) => ({ cls: splitClass(d) + (past.includes(d) && !both(d) ? " missed" : ""), tip: dayTip(d) }),
    },
    gh: {
      legend: scale("gh"),
      cell: (d) => ({ cls: `gh${ghLevel(ghCount(d))}`, tip: `${plural(ghCount(d), "contribution")}\n${fmtDay(d)}` }),
    },
    lc: {
      legend: scale("lc"),
      cell: (d) => ({
        cls: `lc${Math.min(lcList(d).length, 4)}`,
        tip: [`${plural(lcList(d).length, "problem")}\n${fmtDay(d)}`, ...lcList(d).map((p) => `   ${p.title} · ${difficulty[p.slug] ?? "?"}`)].join("\n"),
      }),
    },
  };
  function scale(k) {
    return `<div class="legend scale"><span>less</span>${[0, 1, 2, 3, 4].map((l) => `<i class="c ${k}${l}"></i>`).join("")}<span>more</span></div>`;
  }

  function renderBoard(mode) {
    const m = MODES[mode];
    $("legend").innerHTML = m.legend;
    const months = allDays
      .map((d, i) => (d.endsWith("-01") ? `<span style="grid-column:${Math.floor((startDow + i) / 7) + 1}">${fmtDay(d, { month: "short" })}</span>` : ""))
      .join("");
    const cells = allDays
      .map((d) => {
        const { cls, tip } = m.cell(d);
        const state = beforeYear || d > effToday ? " future" : d === today ? " today" : "";
        return `<i class="c ${cls}${state}" data-tip="${esc(tip)}"></i>`;
      })
      .join("");
    $("hm").innerHTML = `<div class="hm" style="--cols:${cols}">
      <div class="months">${months}</div>
      <div class="wdl"><span></span><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span></div>
      <div class="cells">${'<i class="c pad"></i>'.repeat(startDow)}${cells}</div>
    </div>`;
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.mode === mode));
  }

  $("tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) renderBoard(b.dataset.mode);
  });

  function renderFigures() {
    const fig = (v, label) => `<div><b>${v.toLocaleString()}</b><span>${label}</span></div>`;
    $("figures").innerHTML =
      fig(S.gh.cur, `commit streak · best ${S.gh.best}`) +
      fig(S.lc.cur, `LeetCode streak · best ${S.lc.best}`) +
      fig(data.github?.total ?? 0, `contributions in ${YEAR}`) +
      fig(solves.length, `problems solved in ${YEAR}`);
  }

  // ---------- lower ----------
  function renderLower() {
    $("solves").innerHTML = solves.length
      ? solves
          .slice(0, 10)
          .map((p) => {
            const diff = difficulty[p.slug] ?? "";
            return `<li><span class="diff ${diff}">${diff || "–"}</span>
              <a href="https://leetcode.com/problems/${encodeURIComponent(p.slug)}/" target="_blank" rel="noopener">${esc(p.title)}</a>
              <time>${fmtDay(p.date, { month: "short", day: "numeric" })}</time></li>`;
          })
          .join("")
      : `<li class="empty">Nothing yet. Your first ${YEAR} solve shows up here.</li>`;

    const by = { Easy: 0, Medium: 0, Hard: 0 };
    for (const p of solves) if (difficulty[p.slug] in by) by[difficulty[p.slug]]++;
    const total = by.Easy + by.Medium + by.Hard;
    $("bar").innerHTML =
      `<div class="bar">${total ? Object.entries(by).filter(([, n]) => n).map(([k, n]) => `<i class="${k}" style="flex:${n}"></i>`).join("") : ""}</div>
       <div class="bar-keys">${Object.entries(by).map(([k, n]) => `<div class="${k}"><b>${n}</b><span>${k.toLowerCase()}</span></div>`).join("")}</div>`;

    const p = data.leetcode?.profile;
    $("profile").innerHTML = p
      ? `<b>${p.totalSolved}</b> solved · <b>${p.easy}</b> easy · <b>${p.medium}</b> medium · <b>${p.hard}</b> hard` +
        (p.ranking ? `<br>Global rank <b>${p.ranking.toLocaleString()}</b>` : "")
      : "Shows up after the first sync.";
  }

  // ---------- tooltip ----------
  const tip = $("tip");
  document.addEventListener("mouseover", (e) => {
    const t = e.target.closest("[data-tip]");
    if (!t) return (tip.hidden = true);
    tip.textContent = t.dataset.tip;
    tip.hidden = false;
    const r = t.getBoundingClientRect();
    const w = tip.offsetWidth;
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
    tip.style.top = Math.max(8, r.top - tip.offsetHeight - 10) + "px";
  });
  document.addEventListener("scroll", () => (tip.hidden = true), true);

  // ---------- helpers ----------
  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  }
  function ago(date) {
    const m = Math.round((Date.now() - date) / 6e4);
    if (m < 1) return "just now";
    if (m < 60) return `${m}m ago`;
    if (m < 1440) return `${Math.round(m / 60)}h ago`;
    return `${Math.round(m / 1440)}d ago`;
  }
  function demoData(until) {
    let seed = 11;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const probs = [["two-sum", "Two Sum", "Easy"], ["lru-cache", "LRU Cache", "Medium"], ["merge-k-sorted-lists", "Merge k Sorted Lists", "Hard"], ["number-of-islands", "Number of Islands", "Medium"], ["valid-parentheses", "Valid Parentheses", "Easy"], ["coin-change", "Coin Change", "Medium"], ["trapping-rain-water", "Trapping Rain Water", "Hard"], ["course-schedule", "Course Schedule", "Medium"], ["climbing-stairs", "Climbing Stairs", "Easy"]];
    const days = {}, s = {}, diffs = {};
    let total = 0;
    for (const d of allDays.filter((x) => x <= until)) {
      const late = d > addDays(until, -40); // a clean recent run
      if (late || rand() < 0.93) total += days[d] = 1 + Math.floor(rand() * rand() * 14);
      if (late || rand() < 0.9) {
        s[d] = Array.from({ length: 1 + Math.floor(rand() * rand() * 4) }, (_, i) => {
          const [slug, title, diff] = probs[Math.floor(rand() * probs.length)];
          diffs[slug] = diff;
          return { slug, title, time: toUTC(d) / 1000 + 3600 * (10 + i) };
        });
      }
    }
    return { github: { days, total }, leetcode: { solved: s, difficulty: diffs, profile: { totalSolved: 412, easy: 160, medium: 210, hard: 42, ranking: 184220 } } };
  }

  renderHero();
  renderClock();
  renderBoard("both");
  renderFigures();
  renderLower();
  setInterval(renderClock, 30_000);

  // on small screens, bring today into view
  const sc = $("scroller"), t = sc.querySelector(".c.today");
  if (t && sc.scrollWidth > sc.clientWidth) sc.scrollLeft = t.offsetLeft - sc.clientWidth / 2;
})();
