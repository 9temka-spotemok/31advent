// Все пять подарков открываются по московскому времени (UTC+3).
(() => {
  "use strict";
  const moscowOffset = 3;

  function getState(now = new Date(), year = 2026) {
    const times = [0, 6, 12, 18, 24].map(hour =>
      new Date(Date.UTC(year, 11, 31, hour - moscowOffset))
    );
    const end = times[times.length - 1];
    const available = times.filter(time => time <= now).length;
    const phase = now >= end ? "finished" : available ? "active" : "before";
    const next = times[available] ?? null;
    const seconds = next ? Math.ceil((next - now) / 1000) : 0;
    return { phase, available, next, seconds, times, end };
  }

  const calendar = { getState };
  if (typeof window !== "undefined") window.AdventCalendar = calendar;
  if (typeof module !== "undefined") module.exports = calendar;
})();
