// Date helpers. Days are "YYYY-MM-DD" strings in the configured timezone.
export const makeDayKey = (timeZone) => (date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

export const toUTC = (key) => new Date(key + "T00:00:00Z");

export function addDays(key, n) {
  const d = toUTC(key);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Monday of the week containing `key` (weeks run Monday to Sunday)
export const mondayOf = (key) => addDays(key, -((toUTC(key).getUTCDay() + 6) % 7));

export const fmt = (key, opts) => toUTC(key).toLocaleDateString("en-GB", { timeZone: "UTC", ...opts });

// Hours and minutes left until midnight in `timeZone`
export function timeLeft(timeZone, now = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((x) => [x.type, Number(x.value)])
  );
  const left = 1440 - (p.hour * 60 + p.minute);
  return { hour: p.hour, h: Math.floor(left / 60), m: left % 60 };
}
