// 영단어30 핵심 로직 (화면과 무관). 기록은 '시험 1회 = 이벤트 1개'로 쌓아 두 기기의 기록을 합쳐도 잃지 않는다.
export const PER_DAY = 30;
export const perDay = level => (level === "gahee" ? 50 : PER_DAY);
export const parsePairs = text => text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.includes("|") && !l.startsWith("#")).map(l => {
  const [word, meaning] = l.split("|");
  return { word, meaning };
});

export function parseWords(text) {
  return text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.trim() && !l.startsWith("#")).map(l => {
    const [word, ipa, pos, meaning, example, translation] = l.split("|").map(s => s.trim());
    return { word, ipa, pos, meaning, example, translation };
  });
}

export const LEVELS = {
  A2: ["초급", "익숙한 일상에서 짧게 나누는 대화"],
  B1: ["중급", "여행과 일상의 대부분을 해결하는 대화"],
  B2: ["중상급", "내 의견과 이유를 자세히 말하는 대화"],
  C1: ["고급", "업무와 토론에서 쓰는 정확한 표현"],
  C2: ["최상급", "원어민처럼 미묘한 차이까지 살린 표현"],
  gahee: ["가희님 전용", "받은 엑셀 단어를 A부터 Z까지 순서대로"],
  mix: ["B1~C1 섞기", "수준을 나누기 전에 하던 단어"], // 예전 기록이 있을 때만 보인다
};
export function parseLevels(text) {
  const out = {};
  for (const l of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!l.trim() || l.startsWith("#")) continue;
    const i = l.indexOf("|");
    (out[l.slice(0, i)] ||= []).push(parseWords(l.slice(i + 1))[0]);
  }
  return out;
}

export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const utc = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export const dayNumber = (start, day) => Math.round((utc(day) - utc(start)) / 864e5) + 1;

export const emptyState = today => ({ start: today, events: [], assigned: {} });

const isDay = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
export function cleanState(s) {
  if (!s || !isDay(s.start) || !Array.isArray(s.events)) return null;
  const events = s.events.filter(e => e && typeof e.id === "string" && isDay(e.day) && Array.isArray(e.wrong) && Number.isFinite(e.ts));
  const assigned = {};
  for (const [d, a] of Object.entries(s.assigned || {}))
    if (isDay(d) && a && Number.isFinite(a.ts) && Array.isArray(a.words)) assigned[d] = a;
  return { start: s.start, events, assigned };
}

export function mergeStates(a, b) {
  const events = new Map();
  for (const e of [...a.events, ...b.events]) events.set(e.id, e);
  const assigned = { ...a.assigned };
  for (const [d, v] of Object.entries(b.assigned))
    if (!assigned[d] || v.ts < assigned[d].ts) assigned[d] = v; // 먼저 정해진 복습 단어를 쓴다
  // 아직 시험을 안 본 기기의 시작일은 의미가 없으므로 시험 기록이 있는 쪽을 우선한다
  const starts = [a, b].filter(s => s.events.length).map(s => s.start);
  const start = starts.length ? starts.sort()[0] : [a.start, b.start].sort()[1];
  return {
    start,
    events: [...events.values()].sort((x, y) => x.ts - y.ts || (x.id < y.id ? -1 : 1)),
    assigned: Object.fromEntries(Object.entries(assigned).sort(([x], [y]) => (x < y ? -1 : 1))),
  };
}

// 전체 기록: 수준마다 시작일과 시험 기록을 따로 둔다
export const emptyAll = () => ({ v: 2, levels: {} });
export function cleanAll(s) {
  if (s?.v === 2 && s.levels && typeof s.levels === "object") {
    const levels = {};
    for (const [k, v] of Object.entries(s.levels)) { const c = cleanState(v); if (c && Object.hasOwn(LEVELS, k)) levels[k] = c; }
    return { v: 2, levels };
  }
  const old = s?.v === undefined ? cleanState(s) : null; // 수준을 나누기 전의 기록
  return old && { v: 2, levels: old.events.length ? { mix: old } : {} };
}
export function mergeAll(a, b) {
  const levels = {};
  for (const k of Object.keys(LEVELS)) {
    const x = a.levels[k], y = b.levels[k];
    if (x || y) levels[k] = mergeStates(x || y, y || x);
  }
  return { v: 2, levels };
}

function seeded(seed) { // 날짜마다 같은 순서가 나오는 난수
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(list, rnd = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Study {
  constructor(words, state, per = PER_DAY) {
    this.per = per;
    this.words = words;
    this.byName = new Map(words.map(w => [w.word, w]));
    this.state = state;
  }
  isReview(day) { return dayNumber(this.state.start, day) > Math.ceil(this.words.length / this.per); }
  size(day) { return this.isReview(day) ? this.per : this.words.slice((dayNumber(this.state.start, day) - 1) * this.per).slice(0, this.per).length; }
  wrongCounts() {
    const c = {};
    for (const e of this.state.events) {
      const missed = new Set(e.wrong);
      for (const w of this.wordsFor(e.day)) {
        if (missed.has(w.word)) c[w.word] = (c[w.word] || 0) + 1;
        else if (c[w.word]) c[w.word]--;
      }
    }
    return c;
  }
  wordsFor(day) {
    const n = dayNumber(this.state.start, day);
    if (n < 1) return [];
    if (!this.isReview(day)) return this.words.slice((n - 1) * this.per, n * this.per);
    const saved = (this.state.assigned[day]?.words || []).map(w => this.byName.get(w)).filter(Boolean);
    if (saved.length === this.per) return saved;
    const c = this.state.events.some(e => e.day === day) ? {} : this.wrongCounts();
    const pick = shuffle(this.words, seeded(day)).sort((a, b) => (c[b.word] || 0) - (c[a.word] || 0)).slice(0, this.per);
    this.state.assigned[day] = { ts: Date.now(), words: pick.map(w => w.word) };
    return pick;
  }
  result(day) {
    const ev = this.state.events.filter(e => e.day === day);
    return ev.length ? { best: Math.max(...ev.map(e => this.size(day) - e.wrong.length)), tries: ev.length } : null;
  }
  status(day, today) {
    if (day < this.state.start || day > today) return "none";
    if (this.result(day)) return "done";
    return day === today ? "today" : "missed";
  }
  record(day, wrong, ts = Date.now()) {
    const id = `${ts.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    this.state.events.push({ id, day, wrong: wrong.map(w => w.word), ts });
  }
}

const senses = m => new Set(m.replace(/\([^)]*\)|\[[^\]]*\]|\d+\./g, ",").split(/[\s,;~]+/).filter(s => s.length >= 2));
const overlaps = (a, b) => [...a].some(x => b.has(x));
export function makeChoices(word, words, rnd = Math.random) {
  const used = senses(word.meaning), picks = [];
  const rest = shuffle(words.filter(w => w.word !== word.word), rnd);
  for (const w of [...rest.filter(w => w.pos === word.pos), ...rest.filter(w => w.pos !== word.pos)]) {
    const s = senses(w.meaning);
    if (overlaps(s, used)) continue; // 뜻이 겹치면 보기에서 뺀다
    picks.push(w);
    s.forEach(x => used.add(x));
    if (picks.length === 3) break;
  }
  return shuffle([word, ...picks], rnd);
}
const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[-\u2010-\u2015]/g, " ").trim().split(/\s+/).join(" ");
export const spellingOk = (answer, word) => norm(answer) === norm(word.word);
export const hint = word => word.word.split(" ").map((p, i) =>
  [...p].map((c, j) => (c === "-" ? "-" : i === 0 && j === 0 ? c : "_")).join(" ")).join("\u2003");
