// 뜻 쓰기 채점: 어미, 조사, 띄어쓰기를 무시하고 비교한다. 뜻이 여러 개면 하나만 맞아도 정답이다.
const nfd = s => s.normalize("NFD"), N = s => nfd(s);
const any = (...l) => l.map(N).sort((a, b) => b.length - a.length).join("|");
const B = "\u11b8", NN = "\u11ab", L = "\u11af", M = "\u11b7"; // 받침 ㅂ ㄴ ㄹ ㅁ
const ADV = new Set("매우 몹시 아주 크게 더 더욱 대단히 극히 완전히 널리 잘 꽤 너무 많이 무척 굉장히 정말 간곡히 간절히 서로 다시 갑자기 차츰 점점 자꾸만 심히 조금 약간 좀".split(" "));
const PART = new RegExp(`^(${any("을", "를", "이", "가", "은", "는", "의", "에", "에게", "으로", "로", "와", "과", "도", "이나", "나")})$`);
// 혼자서는 뜻을 알 수 없는 말
const WEAK = new Set();

// 비교에 쓰는 꼴들. 포기하다 = 포기하는 = 포기함 = 포기. 명사일 수도 있으므로 원래 꼴도 남긴다 (속담 ≠ 속다)
const END = new RegExp(`(${any("다", "는", "은", "던", "음")}|${NN}|${M})$`);
const NOUN = new RegExp(`(${any("하게만드", "게만드", "하게하", "케하", "게하", "해지", "시키", "스러우", "로우", "하기", "되기", "하", "되", "적이")})$`);
export function stems(word) {
  const t = N(word.replace(/\s/g, "").replace(/했/g, "하").replace(/됐/g, "되")), out = new Set([t]);
  const cut = (x, re) => { const r = x.replace(re, ""); return r !== x && r.length >= 2 ? r : null; };
  const put = x => { if (!x) return; out.add(x); const n = cut(x, NOUN); if (n) out.add(n); };
  put(cut(t, END)); put(cut(t, new RegExp(`(${any("히", "의", "적", "게", "하기", "되기")})$`)));
  if (new RegExp(`${B}(${any("다", "은", "는")})$`).test(t)) put(t.replace(new RegExp(`${B}(${any("다", "은", "는")})$`), N("우"))); // 무섭다 = 무서운
  if (new RegExp(`${L}${N("다")}$`).test(t)) put(t.slice(0, -3)); // 힘들다 = 힘든
  return [...out];
}
"하 되 주 있다 없다 않다 못하다 많다 적다 이다 가다 두다 받다 보다 보이다 나다 나는 내다 들다 들 만들다 좋다 쉽다 어렵다 모르다 걸다 피우다 지다 굴다 놓다 같다 사람 것 행위 일 상태 말 잇다 얻다 하는 되는 주는 가지다 알다".split(" ").forEach(w => stems(w).forEach(k => WEAK.add(k)));

const clean = s => s.replace(/[~∼…]|\.{2,}/g, " ").replace(/[^가-힣\s]/g, " ").trim();
const particle = new RegExp(`(${any("에게서", "으로부터", "에게", "에서", "으로", "이나", "을", "를", "이", "가", "에", "의", "로", "와", "과")})$`);
const words = s => clean(s).split(/\s+/).filter((w, i, l) => w && !(l.length > 1 && PART.test(N(w))));
const bare = w => { const r = N(w).replace(particle, ""); return r.length >= 2 ? r : N(w); };
const tail = new Set(["사람", "것", "행위", "일"]);

function keys(phrase) {
  let w = words(phrase);
  if (!w.length) return null;
  const kept = w.filter((x, i) => i === w.length - 1 || !ADV.has(x));
  const short = kept.length > 1 && tail.has(kept.at(-1)) ? kept.slice(0, -1) : kept;
  const join = l => stems(l.slice(0, -1).map(bare).join("").normalize("NFC") + l.at(-1));
  return { full: new Set([...stems(clean(phrase)), ...stems(w.join("")), ...join(kept), ...join(short), ...stems(short.join(""))]), w: kept, parts: kept.map((x, i) => (i === kept.length - 1 ? stems(x) : [bare(x)])) };
}

// 엑셀 뜻에는 헷갈리는 다른 단어의 메모(obey-따르다)와 파생어가 섞여 있다
export const koreanOnly = m => m.replace(/\b(cf|ex|opps?)\b\s*\)?.*$/i, "").replace(/[A-Za-z]{3,}\s*[-–]\s*[가-힣].*$/, "")
  .replace(/[A-Za-z+=↔→][A-Za-z+=↔→\s-]*/g, " ").replace(/[([]([^가-힣]*)[)\]]/g, " ").replace(/\s+([,;)\]])/g, "$1").replace(/([,;])(\s*[,;.])+/g, "$1").replace(/\s{2,}/g, " ").replace(/^[\s,;/~]+|[\s,;/~(]+$/g, "");

export function senses(meaning) {
  const m = koreanOnly(meaning), out = new Set();
  const flat = m.replace(/[([]([^)\]]*)[)\]]/g, (_, x) => x.replace(/[,;/.·]/g, " "));
  const cut = m.replace(/[([][^)\]]*[)\]]/g, " ");
  for (const s of [cut, flat]) for (const p of s.replace(/\.{2,}/g, " ").split(/[,;/.]|\d+/)) {
    const t = clean(p).split(/\s+/);
    while (t.length && (!t[0] || PART.test(N(t[0])))) t.shift();
    if (t.length) out.add(t.join(" "));
  }
  return [...out];
}

export function parseSynonyms(text) {
  const map = new Map();
  text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.trim() && !l.startsWith("#")).forEach((l, i) => {
    for (const w of l.split(",")) for (const k of keys(w)?.full || []) { if (!map.has(k)) map.set(k, new Set()); map.get(k).add(i); }
  });
  return map;
}

const meet = (a, b) => [...a].some(x => b.has(x));
const groups = (k, syn) => new Set([...k.full].flatMap(x => [...(syn.get(x) || [])]));
const adverbial = w => /(을|를|에|에게|에서|으로|로|히|게|이나)$/.test(w) || ADV.has(w);

export function meaningOk(answer, meaning, syn = new Map()) {
  const mine = answer.split(/[,;/.·\n]/).flatMap(p => [p.replace(/[([][^)\]]*[)\]]/g, " "), p]).map(keys).filter(Boolean);
  const real = senses(meaning).map(keys).filter(Boolean);
  return mine.some(a => {
    const g = groups(a, syn);
    return real.some(r => {
      if (meet(a.full, r.full) || meet(g, groups(r, syn))) return true;
      // "권력을 빼앗다"나 "빼앗다"는 "권력이나 지위를 빼앗다"의 뜻으로 인정한다. 부정하는 말을 빠뜨리면 안 된다
      const same = (x, y) => x.some(k => y.includes(k));
      if (!same(a.parts.at(-1), r.parts.at(-1)) || !a.parts.every(p => r.parts.some(q => same(p, q)))) return false;
      const left = r.w.filter((_, i) => !a.parts.some(p => same(p, r.parts[i])));
      if (left.some(w => /^(없|않|못|안$)/.test(w))) return false;
      return a.parts.length > 1 || (!a.parts[0].some(k => WEAK.has(k)) && left.every(adverbial));
    });
  });
}
