// 영단어30 핵심 로직 (화면과 무관). 기록은 '시험 1회 = 이벤트 1개'로 쌓아 두 기기의 기록을 합쳐도 잃지 않는다.
export const PER_DAY = 30;

export function parseWords(text) {
  return text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.trim() && !l.startsWith("#")).map(l => {
    const [word, ipa, pos, meaning, example, translation] = l.split("|").map(s => s.trim());
    return { word, ipa, pos, meaning, example, translation };
  });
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
  const start = (starts.length ? starts : [a.start, b.start]).sort()[0];
  return {
    start,
    events: [...events.values()].sort((x, y) => x.ts - y.ts || (x.id < y.id ? -1 : 1)),
    assigned: Object.fromEntries(Object.entries(assigned).sort(([x], [y]) => (x < y ? -1 : 1))),
  };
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
  constructor(words, state) {
    this.words = words;
    this.byName = new Map(words.map(w => [w.word, w]));
    this.state = state;
  }
  isReview(day) { return dayNumber(this.state.start, day) * PER_DAY > this.words.length; }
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
    if (!this.isReview(day)) return this.words.slice((n - 1) * PER_DAY, n * PER_DAY);
    const saved = (this.state.assigned[day]?.words || []).map(w => this.byName.get(w)).filter(Boolean);
    if (saved.length === PER_DAY) return saved;
    const c = this.state.events.some(e => e.day === day) ? {} : this.wrongCounts();
    const pick = shuffle(this.words, seeded(day)).sort((a, b) => (c[b.word] || 0) - (c[a.word] || 0)).slice(0, PER_DAY);
    this.state.assigned[day] = { ts: Date.now(), words: pick.map(w => w.word) };
    return pick;
  }
  result(day) {
    const ev = this.state.events.filter(e => e.day === day);
    return ev.length ? { best: Math.max(...ev.map(e => PER_DAY - e.wrong.length)), tries: ev.length } : null;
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
const norm = s => s.toLowerCase().replace(/[-\u2010-\u2015]/g, " ").trim().split(/\s+/).join(" ");
export const spellingOk = (answer, word) => norm(answer) === norm(word.word);
export const hint = word => word.word.split(" ").map((p, i) =>
  [...p].map((c, j) => (c === "-" ? "-" : i === 0 && j === 0 ? c : "_")).join(" ")).join("\u2003");
