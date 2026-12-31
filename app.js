import * as C from "./core.js";
import { syncState } from "./sync.js";

const $ = id => document.getElementById(id);
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
}
const btn = (text, onclick, cls = "") => h("button", { class: cls, type: "button", onclick }, text);
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const store = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const text = async f => (await fetch(f)).text();
const [levelText, mixText] = await Promise.all([text("levels.txt"), text("words.txt")]);
const words = { ...C.parseLevels(levelText), mix: C.parseWords(mixText) };
let today = C.iso(new Date());
let all = C.cleanAll(load("word30-v2")) || C.cleanAll(load("word30")) || C.emptyAll();
let level = localStorage.getItem("word30-level"), study = null;
const token = () => localStorage.getItem("word30-token");
const save = () => store("word30-v2", all);
let day = today, month = day.slice(0, 7), hidden = false, open = new Set(), syncMsg = "", exam = null;
const nice = d => { const t = new Date(d + "T12:00"); return `${t.getMonth() + 1}월 ${t.getDate()}일 ${"일월화수목금토"[t.getDay()]}요일`; };

// ---------- 발음 ----------
function say(text) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US"; u.rate = 0.9;
  const v = speechSynthesis.getVoices().find(v => v.lang.replace("_", "-") === "en-US" && v.localService);
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

function go(tab) {
  document.body.dataset.tab = tab;
  for (const b of $("tabs").children) b.toggleAttribute("aria-current", b.dataset.go === tab), b.dataset.go === tab && b.setAttribute("aria-current", "page");
  scrollTo(0, 0); $("main").scrollTop = 0;
}
$("tabs").addEventListener("click", e => {
  const t = e.target.dataset.go;
  if (!t) return;
  if (t === "exam" && (!exam || exam.done)) { exam = null; drawExam(); }
  go(t);
});

// ---------- 수준 고르기 ----------
function openLevel(k, picked) {
  // 고르기만 하고 시험을 본 적 없는 수준은 고른 날부터 1일차로 시작한다
  if (!all.levels[k] || (picked && !all.levels[k].events.length)) all.levels[k] = C.emptyState(today);
  if (exam && exam.level !== k) { exam = null; keepExam(); }
  level = k; localStorage.setItem("word30-level", k);
  study = new C.Study(words[k], all.levels[k]);
  day = today < study.state.start ? study.state.start : today;
  month = day.slice(0, 7); open.clear();
  document.body.classList.remove("pick");
  save(); drawWords(); drawCal(); drawExam();
}
function drawLevels() {
  document.body.classList.add("pick");
  const card = k => {
    const [name, desc] = C.LEVELS[k], n = all.levels[k]?.events.length;
    return h("button", { type: "button", class: study && k === level ? "now" : "", onclick: () => { if (study && k === level) { document.body.classList.remove("pick"); drawWords(); } else openLevel(k, true); go("words"); } },
      h("b", { class: k === "mix" ? "mix" : "" }, k === "mix" ? "이전" : k), h("strong", {}, name + (study && k === level ? " (지금 하는 수준)" : n ? ` (시험 ${n}번 봄)` : "")),
      h("span", { class: "soft" }, desc), h("span", { class: "soft en" }, words[k].slice(0, 4).map(w => w.word).join(", ")));
  };
  $("words").replaceChildren(h("h1", {}, "어느 수준으로 외울까요?"),
    h("p", { class: "soft" }, "예시 단어 중 절반쯤 모르는 수준이 알맞습니다. 나중에 바꿀 수 있고, 기록은 수준마다 따로 남습니다."),
    ...(exam && !exam.done ? [h("p", { class: "red" }, "다른 수준을 고르면 풀던 시험은 기록되지 않습니다.")] : []),
    h("div", { class: "levels" }, Object.keys(C.LEVELS).filter(k => k !== "mix" || all.levels.mix).map(card)));
}

// ---------- 단어 ----------
const levelName = () => (level === "mix" ? C.LEVELS.mix[0] : `${level} ${C.LEVELS[level][0]}`);
function drawWords() {
  if (!study || document.body.classList.contains("pick")) return drawLevels();
  const res = study.result(day), list = study.wordsFor(day);
  save();
  const kind = study.isReview(day) ? "복습 30개, 많이 틀린 단어부터" : "새 단어 30개";
  $("words").replaceChildren(
    h("div", { class: "head" }, h("h1", {}, nice(day)),
      h("p", { class: "soft" }, `${levelName()}, ${C.dayNumber(study.state.start, day)}일차 ${kind}`),
      h("p", { class: "soft" }, res ? `최고 ${res.best}/30점, ${res.tries}번 응시` : "아직 시험을 보지 않았습니다"),
      h("div", { class: "row" },
        btn("시험 보기", () => { if (!exam || exam.done || exam.day !== day) exam = null; drawExam(); go("exam"); }, "main"),
        btn(hidden ? "뜻 보이기" : "뜻 가리기", () => { hidden = !hidden; open.clear(); drawWords(); }),
        btn("수준 바꾸기", () => { drawLevels(); go("words"); }),
        day !== today && btn("오늘로 가기", () => pick(today)))),
    ...list.map(wordRow));
}
function wordRow(w) {
  const cover = hidden && !open.has(w.word);
  const row = h("div", { class: "w" }, h("h2", {}, w.word), h("span", { class: "soft en" }, `[${w.ipa}]`),
    h("div", { class: "acts" }, btn("발음", () => say(w.word)),
      h("a", { href: "https://en.dict.naver.com/#/search?query=" + encodeURIComponent(w.word), target: "_blank", rel: "noopener" }, "사전")),
    h("div", { class: "body" },
      cover ? btn("눌러서 뜻 보기", () => { open.add(w.word); row.replaceWith(wordRow(w)); }, "cover") : h("p", {}, `[${w.pos}] ${w.meaning}`),
      h("p", { class: "en" }, w.example), !cover && h("p", { class: "soft" }, w.translation)));
  return row;
}
function pick(d) { day = d; month = d.slice(0, 7); open.clear(); drawWords(); drawCal(); go("words"); }

// ---------- 달력 ----------
function moveMonth(n) {
  const [y, m] = month.split("-").map(Number);
  month = C.iso(new Date(y, m - 1 + n, 1)).slice(0, 7);
  drawCal();
}
function drawCal() {
  if (!study) return;
  const [y, m] = month.split("-").map(Number);
  const cells = Array.from({ length: new Date(y, m - 1, 1).getDay() }, () => h("i"));
  let done = 0, total = 0;
  for (let n = 1; n <= new Date(y, m, 0).getDate(); n++) {
    const d = `${month}-${String(n).padStart(2, "0")}`, st = study.status(d, today);
    const note = { done: () => `✓${study.result(d).best}`, missed: () => "미응시", today: () => "오늘", none: () => "" }[st]();
    done += st === "done"; total += st !== "none";
    cells.push(h("button", { type: "button", class: `d ${st}${d === day ? " sel" : ""}`, disabled: st === "none", "aria-label": `${n}일 ${note}`, onclick: () => pick(d) }, String(n), h("small", {}, note)));
  }
  $("cal").replaceChildren(
    h("div", { class: "row between month" }, h("h1", {}, `${y}년 ${m}월`), h("div", { class: "row" }, btn("이전", () => moveMonth(-1)), btn("다음", () => moveMonth(1)))),
    h("div", { class: "grid" }, [..."일월화수목금토"].map(c => h("span", {}, c)), cells),
    h("p", { class: "soft", style: "margin-top:14px" }, `${levelName()} 기록`), h("p", { class: "soft" }, total ? `이번 달 ${total}일 중 ${done}일 시험 완료 (✓ 옆은 최고 점수)` : "이 달에는 기록이 없습니다"),
    syncBox());
}

// ---------- 기기 간 기록 맞추기 ----------
function syncBox() {
  if (token()) return h("div", { class: "sync" }, h("p", { id: "syncmsg", class: "soft", role: "status" }, syncMsg || "기록을 맞추는 중입니다"),
    h("div", { class: "row", style: "margin-top:8px" }, btn("지금 맞추기", sync), btn("연결 끊기", () => { localStorage.removeItem("word30-token"); syncMsg = ""; drawCal(); })));
  const input = h("input", { type: "password", placeholder: "연결 키 붙여넣기", "aria-label": "연결 키", autocomplete: "off" });
  return h("details", { class: "sync" }, h("summary", {}, "다른 기기와 기록 맞추기 (선택)"),
    h("ol", { class: "soft" },
      h("li", {}, h("a", { href: "https://github.com/settings/tokens/new?scopes=gist&description=word30", target: "_blank", rel: "noopener" }, "GitHub에서 연결 키 만들기"), "를 엽니다. gist만 체크된 상태로 두세요."),
      h("li", {}, "맨 아래 Generate token을 누르고 나온 키를 복사합니다."),
      h("li", {}, "아래에 붙여넣습니다. 쓰는 기기마다 한 번씩 합니다.")),
    input, btn("연결하기", () => { const v = input.value.trim(); if (v) { localStorage.setItem("word30-token", v); syncMsg = ""; drawCal(); sync(); } }, "main"));
}
let syncing = null, again = false;
function sync() {
  if (!token()) return Promise.resolve();
  if (syncing) { again = true; return syncing; }
  const used = token();
  syncing = (async () => {
    try {
      const merged = await syncState(used, () => all);
      if (token() !== used) return;
      const before = JSON.stringify(all);
      all = C.mergeAll(all, merged);
      if (study) study.state = all.levels[level];
      save();
      const t = new Date();
      syncMsg = `${t.getHours()}시 ${String(t.getMinutes()).padStart(2, "0")}분에 기록을 맞췄습니다`;
      if (JSON.stringify(all) !== before) { if (study && day < study.state.start) day = today; drawWords(); drawCal(); }
    } catch (e) { syncMsg = e.message; }
    if ($("syncmsg")) $("syncmsg").textContent = syncMsg;
  })().finally(() => { syncing = null; if (again) { again = false; sync(); } });
  return syncing;
}

// ---------- 시험 (중간에 앱이 닫혀도 이어서 풀 수 있게 저장) ----------
function keepExam() {
  if (!exam || exam.done) localStorage.removeItem("word30-exam");
  else store("word30-exam", { level: exam.level, mode: exam.mode, day: exam.day, practice: exam.practice, i: exam.i, qs: exam.qs.map(w => w.word), wrong: exam.wrong.map(w => w.word) });
}
function restoreExam() {
  const x = load("word30-exam");
  if (!x || !Array.isArray(x.qs) || (x.level || "mix") !== level) return;
  const back = l => l.map(w => study.byName.get(w));
  const qs = back(x.qs), wrong = back(x.wrong);
  if ([...qs, ...wrong].every(Boolean) && x.i < qs.length) exam = { ...x, level, qs, wrong };
}
function start(mode, subset) {
  exam = { level, mode, day, practice: !!subset, i: 0, wrong: [], qs: C.shuffle(subset || study.wordsFor(day)) };
  keepExam(); drawExam(); go("exam");
}
function drawExam() {
  if (!study) return;
  const box = $("exam");
  if (!exam) return box.replaceChildren(h("h1", {}, "시험 방식을 고르세요"),
    h("p", { class: "soft" }, `${levelName()}, ${nice(day)} 단어 30문제. 끝까지 풀면 달력에 체크됩니다.`),
    h("div", { class: "modes" }, btn("뜻 고르기", () => start("choice"), "main"), h("p", { class: "soft" }, "영어를 보고 네 개 중에서 맞는 뜻을 고릅니다"),
      btn("영어 쓰기", () => start("write"), "main"), h("p", { class: "soft" }, "뜻을 보고 영어 단어를 직접 씁니다. 첫 글자를 알려 줍니다")));
  if (exam.done) return drawResult();
  const x = exam, w = x.qs[x.i];
  x.answered = false;
  const fb = h("div", { class: "fb", role: "status" });
  const quit = btn("그만두기", () => {
    if (!quit.dataset.sure) { quit.dataset.sure = 1; quit.textContent = "기록 없이 그만두기"; quit.classList.add("red"); return; }
    exam = null; keepExam(); drawExam();
  });
  const top = [h("div", { class: "row between" }, h("span", { class: "soft" }, `${nice(x.day)} ${x.i + 1} / ${x.qs.length}${x.practice ? " 틀린 단어 연습" : ""}`), quit),
    h("div", { class: "bar" }, h("i", { style: `width:${100 * x.i / x.qs.length}%` }))];
  if (x.mode === "choice") {
    x.choices = C.makeChoices(w, study.words);
    x.btns = x.choices.map((c, i) => btn(`${"①②③④"[i]} ${c.meaning}`, () => choose(i)));
    x.fb = fb;
    box.replaceChildren(...top, h("p", { class: "q" }, w.word), h("p", { class: "soft en" }, `[${w.ipa}] ${w.pos}`), h("div", { class: "opts" }, x.btns), fb);
  } else {
    x.input = h("input", { class: "en", autocapitalize: "none", autocorrect: "off", autocomplete: "off", spellcheck: "false", enterkeyhint: "done", lang: "en", "aria-label": "영어 단어" });
    x.fb = fb;
    const form = h("form", { onsubmit: e => { e.preventDefault(); write(); } }, x.input, h("button", { class: "main", style: "margin-top:12px;width:100%" }, "확인"));
    box.replaceChildren(...top, h("p", { class: "soft" }, `[${w.pos}]`), h("p", { class: "qk" }, w.meaning), h("p", { class: "hint en" }, C.hint(w)), form, fb);
    x.input.focus();
  }
}
function choose(i) {
  const x = exam, w = x.qs[x.i];
  if (x.answered) return;
  x.btns.forEach((b, j) => { b.disabled = true; if (x.choices[j] === w) b.classList.add("ok"); else if (j === i) b.classList.add("no"); });
  feedback(w, x.choices[i] === w);
}
function write() {
  const x = exam, w = x.qs[x.i];
  if (x.answered || !x.input.value.trim()) return;
  const ok = C.spellingOk(x.input.value, w);
  x.input.readOnly = true; x.input.classList.add(ok ? "ok" : "no");
  x.input.form.querySelector("button").remove();
  feedback(w, ok);
}
function feedback(w, ok) {
  const x = exam;
  x.answered = true; x.shown = Date.now();
  if (!ok) x.wrong.push(w);
  x.i++;
  // 답을 본 문제는 다시 나오지 않게 바로 저장한다
  if (x.i < x.qs.length) keepExam();
  else finish();
  const next = btn(x.i < x.qs.length ? "다음 문제" : "결과 보기", advance, "main");
  x.fb.replaceChildren(h("strong", { class: ok ? "" : "red" }, ok ? "맞았습니다" : `틀렸습니다. 정답: ${w.word}, ${w.meaning}`),
    h("p", { class: "en" }, w.example), h("p", { class: "soft" }, w.translation), next);
  say(w.word);
  next.scrollIntoView({ block: "nearest" });
}
function finish() {
  const x = exam;
  if (!x.practice) { study.record(x.day, x.wrong); save(); drawWords(); month = x.day.slice(0, 7); drawCal(); sync(); }
  localStorage.removeItem("word30-exam");
}
function advance() {
  if (exam.i >= exam.qs.length) exam.done = true;
  drawExam();
  scrollTo(0, 0); $("main").scrollTop = 0;
}
function drawResult() {
  const x = exam, n = x.qs.length, bad = x.wrong;
  $("exam").replaceChildren(h("h1", {}, `${n}문제 중 ${n - bad.length}개 맞았습니다`),
    h("p", { class: "soft" }, x.practice ? "연습은 점수에 기록되지 않습니다." : `${nice(x.day)} 시험 완료로 체크했습니다. 최고 ${study.result(x.day).best}/30점`),
    h("div", { class: "row", style: "margin:16px 0" }, bad.length > 0 && btn("틀린 단어만 다시", () => { day = x.day; start(x.mode, bad); }, "main"),
      btn("시험 다시 보기", () => { exam = null; drawExam(); }), btn("단어 목록", () => pick(x.day))),
    ...bad.map(w => h("div", { class: "miss" }, h("strong", { class: "en" }, w.word), h("p", {}, w.meaning))));
}
addEventListener("keydown", e => {
  if (document.body.dataset.tab !== "exam" || !exam || exam.done || e.repeat || e.isComposing) return;
  if (exam.answered) { // 답을 낸 Enter가 그대로 다음 문제로 넘어가지 않게 한다
    if (e.key === "Enter" && Date.now() - exam.shown > 250) { e.preventDefault(); advance(); }
  } else if (exam.mode === "choice" && "1234".includes(e.key) && exam.choices[e.key - 1]) choose(e.key - 1);
});

// ---------- 시작, 날짜 바뀜 ----------
function refresh() {
  const now = C.iso(new Date());
  if (now !== today && !study) today = day = now;
  else if (now !== today) {
    const follow = day === today;
    today = now;
    if (follow && now >= study.state.start) { day = now; month = now.slice(0, 7); open.clear(); drawWords(); if (!exam) drawExam(); }
    drawCal();
  }
}
setInterval(refresh, 20000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { refresh(); sync(); } });
addEventListener("online", sync);
if (!level && all.levels.mix) level = "mix"; // 예전부터 쓰던 기기는 하던 단어로 이어서 연다
if (level && words[level] && (level !== "mix" || all.levels.mix)) { openLevel(level); restoreExam(); drawExam(); }
else drawLevels();
go(exam ? "exam" : "words"); sync();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
navigator.storage?.persist?.();
