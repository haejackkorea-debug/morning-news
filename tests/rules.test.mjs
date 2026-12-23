import assert from "node:assert/strict";
import { dayInfo } from "../site/rules.js";
const mine = { sat: "odd", red: false };
const on = (y, m, d, s = mine) => dayInfo(new Date(y, m - 1, d), s);
assert.equal(on(2026, 12, 25).work, true); // a red day that is worked
assert.equal(on(2026, 12, 25, { red: true }).work, false);
assert.equal(on(2026, 12, 26).work, true); // even Saturday
assert.equal(on(2027, 1, 9).work, false); // odd Saturday
assert.equal(on(2026, 12, 27).work, false);
assert.equal(on(2027, 2, 8).why, "설 연휴");
assert.equal(on(2027, 2, 9).why, "설 대체공휴일"); // 7 February 2027 is a Sunday
assert.equal(on(2027, 2, 10).work, true);
console.log("rules ok");
