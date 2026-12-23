// Which days are work days, from the visitor's own settings. The first rule that fits wins.
const SEOLLAL = { 2026: 217, 2027: 207, 2028: 127, 2029: 213, 2030: 203, 2031: 123, 2032: 211, 2033: 131, 2034: 219, 2035: 208, 2036: 128, 2037: 215, 2038: 204, 2039: 124, 2040: 212 };
const CHUSEOK = { 2026: 925, 2027: 915, 2028: 1003, 2029: 922, 2030: 912, 2031: 1001, 2032: 919, 2033: 908, 2034: 927, 2035: 916, 2036: 1004, 2037: 924, 2038: 913, 2039: 1002, 2040: 921 };
const RED = { 101: "신정", 301: "3·1절", 505: "어린이날", 606: "현충일", 815: "광복절", 1003: "개천절", 1009: "한글날", 1225: "성탄절" };

const key = d => (d.getMonth() + 1) * 100 + d.getDate();
export const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const national = d => key(d) === 1003 || key(d) === 1009;

function longHoliday(d) {
  for (const [name, table] of [["설", SEOLLAL], ["추석", CHUSEOK]]) {
    const md = table[d.getFullYear()];
    if (!md) continue;
    const day = new Date(d.getFullYear(), Math.floor(md / 100) - 1, md % 100);
    const span = [plus(day, -1), day, plus(day, 1)];
    if (key(d) === key(day)) return name === "설" ? "설날" : name;
    if (span.some(x => key(x) === key(d))) return name + " 연휴";
    // A substitute day follows when the holiday meets a Sunday or another national holiday.
    if (span.some(x => x.getDay() === 0 || national(x))) {
      let sub = plus(day, 2);
      while (sub.getDay() === 0 || sub.getDay() === 6 || national(sub)) sub = plus(sub, 1);
      if (key(sub) === key(d)) return name + " 대체공휴일";
    }
  }
  return null;
}

/** sat: "off" | "work" | "odd" | "even" (which Saturdays are off); red: other public holidays are off too. */
export function dayInfo(d, { sat = "off", red = true } = {}) {
  const long = longHoliday(d);
  if (long) return { work: false, why: long };
  const r = RED[key(d)];
  if (d.getDay() === 0) return { work: false, why: "일요일" };
  if (r && red) return { work: false, why: r };
  if (d.getDay() === 6) {
    if (sat === "off" || sat === "work") return { work: sat === "work", why: "토요일" };
    const odd = d.getDate() % 2 === 1;
    return { work: odd !== (sat === "odd"), why: `${odd ? "홀수" : "짝수"} 날짜 토요일` };
  }
  return { work: true, why: r ? `${r}, 근무하는 빨간날` : "평일" };
}
