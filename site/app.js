import { dayInfo, plus } from "./rules.js";

const $ = id => document.getElementById(id);
/** Builds an element; strings become text, never markup. */
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  e.append(...kids.filter(k => k != null && k !== ""));
  return e;
}
const DAYS = "일월화수목금토";
const two = n => String(n).padStart(2, "0");
const iso = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

// ---- settings: kept in this browser only ----

const STORE = "morning-settings";
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage is blocked; settings last until the page closes */ } };
function tidy(s) {
  if (!s || typeof s !== "object") return {};
  const out = { red: !!s.red, hours: String(s.hours ?? "").slice(0, 40), sat: ["off", "odd", "even", "work"].includes(s.sat) ? s.sat : "off" };
  if (s.place && Number.isFinite(s.place.lat) && Number.isFinite(s.place.lon)) out.place = { name: String(s.place.name).slice(0, 40), lat: s.place.lat, lon: s.place.lon };
  return out;
}
/** A first-time link carries settings after "#set=", a part of the address that browsers never send to the server. */
function fromLink() {
  const m = location.hash.match(/^#set=(.+)$/);
  if (!m) return null;
  history.replaceState(null, "", location.pathname);
  try { return tidy(JSON.parse(decodeURIComponent(m[1]))); } catch { return null; }
}
let set = fromLink();
if (set) write(STORE, set); else set = read(STORE);
set = set && tidy(set);

// ---- clock and work days ----

function tick() {
  const d = new Date();
  $("clock").textContent = `${two(d.getHours())}:${two(d.getMinutes())}`;
  const today = iso(d);
  if (tick.day === today) return;
  tick.day = today;
  $("date").textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 ${DAYS[d.getDay()]}요일`;
  work();
}
function work() {
  const box = $("work");
  if (!set) return box.replaceChildren(el("p", {}, "아래 설정에서 쉬는 날을 정하면 내일 출근하는지 알려 드려요."));
  const d = new Date();
  box.replaceChildren(...["오늘", "내일"].map((name, i) => {
    const day = plus(d, i), w = dayInfo(day, set);
    return el("div", { class: "day" }, el("span", {}, name), el("b", { class: w.work ? null : "off" }, w.work ? "출근" : "쉬는 날"),
      el("small", {}, `${DAYS[day.getDay()]}요일, ${w.why === DAYS[day.getDay()] + "요일" ? "" : w.why}`.replace(/, $/, "") + (w.work && set.hours ? `, ${set.hours}` : "")));
  }));
}

// ---- weather ----

const CLOUD = "M7 18a4.5 4.5 0 0 1 .4-9A6 6 0 0 1 19 10.500a3.800 3.800 0 0 1-.8 7.500z";
const SKY = {
  sun: ["맑음", "#f0a400", "M12 7.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9z", "M12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M5 5l1.700 1.700M17.300 17.300 19 19M19 5l-1.700 1.700M6.700 17.300 5 19"],
  moon: ["맑음", "#8a9ae0", "M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z", ""],
  cloud: ["흐림", "#8d99ad", CLOUD, ""],
  fog: ["안개", "#8d99ad", "", "M4 8h16M4 12h16M4 16h16"],
  rain: ["비", "#3d7be0", "M7 14a4 4 0 0 1 .4-8A5.500 5.500 0 0 1 18 7.500a3.300 3.300 0 0 1-.6 6.500z", "M8 17l-1 4M12.500 17l-1 4M17 17l-1 4"],
  snow: ["눈", "#5fa8d8", "M7 14a4 4 0 0 1 .4-8A5.500 5.500 0 0 1 18 7.500a3.300 3.300 0 0 1-.6 6.500z", "M8 18v.01M12 18v.01M16 18v.01M10 21v.01M14 21v.01"],
  thunder: ["천둥번개", "#d99a00", "M13 2 5 14h6l-1 8 9-13h-6z", ""],
};
const NS = "http://www.w3.org/2000/svg";
function sky(code, day = true) {
  if (code <= 1) return day ? "sun" : "moon";
  if (code === 45 || code === 48) return "fog";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "thunder";
  return code >= 51 ? "rain" : "cloud";
}
function icon(name, size) {
  const [word, color, fill, line] = SKY[name];
  const s = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, role: "img", "aria-label": word })) s.setAttribute(k, v);
  for (const [d, a] of [[fill, { fill: color }], [line, { fill: "none", stroke: color, "stroke-width": 2, "stroke-linecap": "round" }]]) if (d) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    for (const [k, v] of Object.entries(a)) p.setAttribute(k, v);
    s.append(p);
  }
  return s;
}
const deg = n => `${Math.round(n) || 0}°`;

async function weather() {
  const box = $("weather"), p = set?.place;
  $("place").textContent = p ? `${p.name} 날씨` : "날씨";
  if (!p) return box.replaceChildren(el("p", { class: "dim" }, "아래 설정에서 동네를 고르면 날씨가 나와요."));
  const key = `${p.lat},${p.lon}`;
  let w = read("morning-weather");
  if (w?.key !== key) w = null;
  if (!w || Date.now() - w.at > 25 * 60e3) try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,precipitation_probability,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=7`);
    if (!r.ok) throw new Error(r.status);
    w = { key, at: Date.now(), f: await r.json() };
    write("morning-weather", w);
  } catch { /* the last forecast stays */ }
  if (set?.place !== p) return; // the town was changed while this was loading
  if (!w || Date.now() - w.at > 12 * 3600e3) return box.replaceChildren(el("p", { class: "dim" }, "날씨를 가져오지 못했어요. 30분 뒤에 다시 해 볼게요."));
  const { hourly: h, daily: d } = w.f, now = new Date(), stamp = `${iso(now)}T${two(now.getHours())}:00`;
  const i = Math.max(0, h.time.indexOf(stamp)), c = w.f.current ?? { temperature_2m: h.temperature_2m[i], weather_code: h.weather_code[i], is_day: h.is_day[i] };
  const s = sky(c.weather_code, c.is_day), t = Math.max(0, d.time.indexOf(iso(now)));
  box.replaceChildren(
    el("div", { class: "wx-now" }, icon(s, 52), el("strong", {}, deg(c.temperature_2m)), el("span", {}, SKY[s][0])),
    el("p", { class: "dim" }, `최저 ${deg(d.temperature_2m_min[t])}, 최고 ${deg(d.temperature_2m_max[t])}, 비 올 확률 ${d.precipitation_probability_max[t] ?? 0}%`),
    el("div", { class: "hours" }, ...[2, 4, 6, 8, 10, 12].map(n => n + i).filter(n => n < h.time.length).map(n =>
      el("div", {}, el("span", {}, `${+h.time[n].slice(11, 13)}시`), icon(sky(h.weather_code[n], h.is_day[n]), 26), el("b", {}, deg(h.temperature_2m[n])), el("span", { class: "rain" }, `${h.precipitation_probability[n] ?? 0}%`)))),
    el("table", { class: "week" }, el("tbody", {}, ...d.time.slice(t + 1).map((day, n) => {
      const k = n + t + 1;
      return el("tr", {}, el("th", { scope: "row" }, n === 0 ? "내일" : DAYS[new Date(day + "T00:00").getDay()] + "요일"), el("td", {}, icon(sky(d.weather_code[k]), 22)),
        el("td", { class: "rain" }, `${d.precipitation_probability_max[k] ?? 0}%`), el("td", { class: "lo" }, deg(d.temperature_2m_min[k])), el("td", {}, deg(d.temperature_2m_max[k])));
    }))));
}

// ---- news ----

const web = u => /^https?:\/\//.test(u) ? u : null;
const link = (u, ...kids) => el("a", { href: web(u), target: "_blank", rel: "noopener noreferrer" }, ...kids);
function ago(at) {
  const m = Math.max(0, Math.round((Date.now() / 1000 - at) / 60));
  return m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`;
}
/** Numbers with their unit stand out, so a summary can be skimmed. */
function marked(text) {
  return text.split(/(\d[\d,.]*(?:\s?(?:%포인트|%p|%|조|억|만|천|원|달러|명|개|곳|건|년|개월|월|일|세|배|시간))*)/).map((s, i) => i % 2 ? el("strong", {}, s) : /^[가-힣]/.test(s) ? "\u2060" + s : s);
}
const from = names => names.length > 3 ? `${names.slice(0, 2).join(", ")} 외 ${names.length - 2}곳` : names.join(", ");
function row(r) {
  const meta = [`${r.n}개 매체`, r.n > 1 && r.left + r.right ? `진보 ${r.left}, 보수 ${r.right}` : null, r.a ? ago(r.a) : null].filter(Boolean).join(", ");
  const more = el("div", { class: "more" });
  if (r.f) {
    const sure = r.f.filter(f => f.ok), one = r.f.filter(f => !f.ok);
    if (sure.length) more.append(el("ul", { class: "facts" }, ...sure.map(f => el("li", {}, ...marked(f.t), el("small", { title: f.from.join(", ") }, `${from(f.from)} 보도`)))));
    if (one.length) more.append(el("div", { class: "note" }, el("h4", {}, "한 매체만 전한 내용"), ...one.map(f => el("p", {}, `${f.t} (${f.from[0]})`))));
    if (r.d) more.append(el("div", { class: "note differ" }, el("h4", {}, "보도가 엇갈려요"), el("p", {}, r.d)));
    more.append(el("div", { class: "links" }, ...r.src.map(s => link(s.u, s.o))));
  } else more.append(el("div", { class: "arts" }, ...r.arts.map(a => link(a.u, el("b", {}, a.o), el("span", {}, a.t)))));
  const d = el("details", { class: r.f ? "sum" : "plain" }, el("summary", {}, el("h3", {}, r.t), r.l && r.f ? el("p", { class: "lead" }, r.l) : null, el("p", { class: "meta" }, meta)), more);
  d.dataset.key = r.t;
  return d;
}
const FIRST = { must: 8, top: 12, ai: 12 };
const full = new Set();
let shown = null, data = null;
function news() {
  for (const id in FIRST) {
    const box = $(id).lastElementChild, open = new Set([...box.querySelectorAll("details[open]")].map(d => d.dataset.key));
    const rows = full.has(id) ? data[id] : data[id].slice(0, FIRST[id]);
    const sums = rows.filter(r => r.f), plain = rows.filter(r => !r.f);
    box.replaceChildren(...sums.map(row), ...(sums.length && plain.length ? [el("p", { class: "label" }, "제목만 있는 뉴스")] : []), ...plain.map(row));
    box.querySelectorAll("details").forEach(d => { d.open = open.has(d.dataset.key); });
    if (rows.length < data[id].length) {
      const b = el("button", { class: "rest", type: "button" }, `${data[id].length - rows.length}개 더 보기`);
      b.addEventListener("click", () => { full.add(id); news(); box.querySelectorAll("summary")[rows.length]?.focus(); });
      box.append(b);
    }
    $(id).hidden = !data[id].length;
  }
}
function sides() {
  const s = data.sides, claims = s?.claims ?? [];
  if (!claims.length) {
    $("sides-note").textContent = "버튼을 누르면 진보와 보수 쪽 주장을 나란히 정리해 드려요.";
    return $("sides").lastElementChild.replaceChildren();
  }
  $("sides-note").textContent = `${s.show}에서 나온 주장이에요. 사실로 확인된 내용이 아니에요.`;
  const side = (name, list, src) => el("div", { class: "note" }, el("h4", {}, name), ...list.map(t => el("p", {}, t)), el("div", { class: "links" }, ...src.map(x => link(x.u, x.o))));
  $("sides").lastElementChild.replaceChildren(...claims.map(c => el("div", { class: "claim" }, el("h3", {}, c.t),
    el("div", { class: "pair" }, side("진보 쪽 주장", c.l, c.ls), side("보수 쪽 주장", c.r, c.rs)))));
}
function cost() {
  const c = data?.cost;
  $("cost").hidden = !c;
  if (!c) return;
  $("cost-label").textContent = `${+c.month.slice(5)}월 AI 요금 추정`;
  $("cost-usd").textContent = `약 ${c.usd.toFixed(2)}달러`;
  $("cost-bar").max = c.cap;
  $("cost-bar").value = c.usd;
  $("cost-cap").textContent = `이 페이지가 쓴 양으로 계산했어요. ${c.cap}달러가 되면 AI를 멈춰요. 버튼을 누를 때만 요금이 들어요.`;
}
function fresh(failed) {
  const f = $("fresh");
  if (!data) { f.textContent = "뉴스를 가져오지 못했어요. 10분 뒤에 다시 해 볼게요."; f.className = "old"; return; }
  const old = Date.now() / 1000 - data.at > 4 * 3600;
  f.className = old ? "old" : "";
  f.textContent = `${ago(data.at)} ${data.outlets}개 매체에서 모았어요.` + (data.aiAt ? ` AI 요약은 ${ago(data.aiAt)} 썼어요.` : "") +
    (failed ? " 지금은 인터넷 연결이 안 돼요." : old ? " 자동 갱신이 멈춘 것 같아요." : "") + (data.note ? ` AI: ${data.note}` : "");
}
async function load(now) {
  let failed = false;
  try {
    const r = await fetch(`data.json?${Math.floor(Date.now() / (now ? 1e3 : 60e3))}`, { cache: "no-cache" });
    if (!r.ok) throw new Error(r.status);
    data = await r.json();
  } catch { failed = true; }
  if (data && data.at !== shown) { shown = data.at; news(); sides(); cost(); }
  fresh(failed);
}

// ---- the AI works only when asked ----

// The button starts the page's own job on GitHub, which keeps the Google key. The result is published for the phone too.
const JOB = "https://api.github.com/repos/haejackkorea-debug/morning-news/actions/workflows/news.yml/dispatches";
const KEY = "morning-github";
const ASK = { news: ["AI 요약", "요약하는 중이에요"], sides: ["AI로 비교하기", "비교하는 중이에요"] };
$("token-link").href = "https://github.com/settings/personal-access-tokens/new?name=morning-news&target_name=haejackkorea-debug&expires_in=366&actions=write";
let asking = null, wanted = null;
function buttons() {
  for (const k in ASK) {
    $("ask-" + k).disabled = !!asking;
    $("ask-" + k).textContent = ASK[k][asking === k ? 1 : 0];
  }
}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function askAi(task) {
  if (asking) return;
  const key = read(KEY);
  if (!key) { wanted = task; $("token-text").value = ""; $("token").showModal(); return; }
  asking = task;
  buttons();
  let problem = null;
  try {
    await load();
    const before = data?.ran ?? 0;
    const r = await fetch(JOB, { method: "POST", headers: { Authorization: `Bearer ${key}`, Accept: "application/vnd.github+json" }, body: JSON.stringify({ ref: "main", inputs: { ai: task } }) });
    if ([401, 403, 404].includes(r.status)) { localStorage.removeItem(KEY); throw new Error("열쇠가 맞지 않아요. 버튼을 다시 눌러 새 열쇠를 넣어 주세요."); }
    if (!r.ok) throw new Error("GitHub가 요청을 받지 못했어요. 잠시 뒤에 다시 눌러 주세요.");
    const end = Date.now() + 8 * 60e3;
    while ((data?.ran ?? 0) === before) {
      if (Date.now() > end) throw new Error("생각보다 오래 걸리고 있어요. 조금 뒤에 다시 확인해 주세요.");
      await wait(8000);
      await load(true);
    }
  } catch (e) { problem = e instanceof TypeError ? "인터넷 연결을 확인해 주세요." : e.message; }
  asking = null;
  buttons();
  if (problem) { $("fresh").textContent = problem; $("fresh").className = "old"; }
}
for (const k in ASK) $("ask-" + k).addEventListener("click", () => askAi(k));
$("token-cancel").addEventListener("click", () => $("token").close());
$("token-save").addEventListener("click", () => {
  const t = $("token-text").value.trim();
  if (!/^[\w-]{20,300}$/.test(t)) return $("token-text").focus();
  write(KEY, t);
  $("token").close();
  askAi(wanted);
});

// ---- light or dark ----

function paint(theme) {
  document.documentElement.dataset.theme = theme;
  $("theme").textContent = theme === "dark" ? "밝은 화면" : "어두운 화면";
}
paint(read("morning-theme") === "dark" ? "dark" : "light");
$("theme").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  write("morning-theme", next);
  paint(next);
});

// ---- settings window ----

let place;
$("open").addEventListener("click", () => {
  place = set?.place;
  $("town").value = place?.name ?? "";
  $("sat").value = set?.sat ?? "off";
  $("red").checked = set?.red ?? true;
  $("hours").value = set?.hours ?? "";
  $("found").replaceChildren();
  $("setup").showModal();
});
$("cancel").addEventListener("click", () => $("setup").close());
async function search() {
  const q = $("town").value.trim(), say = t => $("found").replaceChildren(el("p", { class: "dim" }, t));
  if (!q) return;
  say("찾고 있어요.");
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=ko&countryCode=KR`);
    const list = (await r.json()).results ?? [];
    if (!list.length) return say("찾지 못했어요. 시나 군 이름으로 찾아보세요.");
    $("found").replaceChildren(...list.map(x => {
      const b = el("button", { type: "button" }, [x.name, x.admin2, x.admin1].filter(Boolean).join(", "));
      b.addEventListener("click", () => { place = { name: x.name, lat: x.latitude, lon: x.longitude }; $("town").value = x.name; say(`${x.name}(으)로 골랐어요. 저장을 눌러 주세요.`); });
      return b;
    }));
  } catch { say("인터넷 연결을 확인해 주세요."); }
}
$("search").addEventListener("click", search);
$("town").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); search(); } });
$("save").addEventListener("click", () => {
  set = tidy({ place, sat: $("sat").value, red: $("red").checked, hours: $("hours").value.trim() });
  write(STORE, set);
  $("setup").close();
  work();
  weather();
});

tick();
weather();
load();
setInterval(tick, 1000);
setInterval(weather, 30 * 60e3);
setInterval(load, 10 * 60e3);
// A PC that wakes from sleep shows old news until the next timer, so look again at once.
document.addEventListener("visibilitychange", () => { if (!document.hidden) { load(); weather(); } });
