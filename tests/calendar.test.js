const test = require("node:test");
const assert = require("node:assert/strict");
const { getState } = require("../calendar.js");

const openings = [
  "2026-12-31T00:00:00+03:00",
  "2026-12-31T06:00:00+03:00",
  "2026-12-31T12:00:00+03:00",
  "2026-12-31T18:00:00+03:00",
  "2027-01-01T00:00:00+03:00"
];
const times = openings.map(iso => new Date(iso));
const end = times[4];

test("30 декабря таймер отсчитывает время до первого открытия", () => {
  const state = getState(new Date("2026-12-30T21:59:58.900+03:00"));
  assert.deepEqual(state, {
    phase: "before", available: 0, next: times[0], seconds: 7202, times, end
  });
});

for (const [index, time] of times.entries()) {
  test(`${openings[index]} — открывается ещё один подарок`, () => {
    const before = getState(new Date(time.getTime() - 1));
    assert.equal(before.phase, index ? "active" : "before");
    assert.equal(before.available, index);
    assert.equal(before.seconds, 1);
    assert.deepEqual(before.next, time);

    const state = getState(time);
    assert.equal(state.phase, time === end ? "finished" : "active");
    assert.equal(state.available, index + 1);
    assert.deepEqual(state.next, times[index + 1] ?? null);
    assert.equal(state.seconds, time === end ? 0 : 6 * 60 * 60);
  });
}

test("после полуночи 1 января все пять подарков остаются доступны", () => {
  for (const now of [new Date("2026-12-31T21:00:00Z"), new Date("2027-12-30T00:00:00Z")]) {
    assert.deepEqual(getState(now), {
      phase: "finished", available: 5, next: null, seconds: 0, times, end
    });
  }
});

test("год можно задать отдельно от текущей даты", () => {
  const state = getState(new Date("2028-12-31T11:30:00+03:00"), 2028);
  assert.equal(state.available, 2);
  assert.deepEqual(state.next, new Date("2028-12-31T12:00:00+03:00"));
  assert.deepEqual(state.end, new Date("2029-01-01T00:00:00+03:00"));
});
