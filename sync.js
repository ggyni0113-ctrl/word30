// 두 기기 기록 맞추기: 사용자 GitHub 계정의 비밀 Gist 파일 하나에 저장한다.
import { cleanState, mergeStates } from "./core.js";
const API = "https://api.github.com/gists", FILE = "word30-progress.json";

export class SyncError extends Error {}

async function call(token, url, opt = {}) {
  let r;
  try {
    r = await fetch(url, { ...opt, cache: "no-store", headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } });
  } catch { throw new SyncError("인터넷에 연결되지 않아 이 기기에만 저장했습니다"); }
  if (r.status === 401) throw new SyncError("연결 키가 틀렸거나 만료되었습니다. 새 키를 넣어 주세요");
  if (r.status === 403 || r.status === 404) throw new SyncError("이 키에는 gist 권한이 없습니다. gist를 체크한 키를 넣어 주세요");
  if (!r.ok) throw new SyncError(`GitHub 응답 오류(${r.status})입니다. 잠시 후 다시 시도하세요`);
  return r.json();
}

async function find(token) {
  const hits = [];
  for (let page = 1; page <= 10; page++) {
    const list = await call(token, `${API}?per_page=100&page=${page}`);
    hits.push(...list.filter(g => g.files[FILE]));
    if (list.length < 100) break;
  }
  // 두 기기가 동시에 만들었을 때도 항상 같은(가장 오래된) 파일을 고른다
  return hits.sort((a, b) => (a.created_at < b.created_at ? -1 : 1))[0]?.id;
}

export async function syncState(token, getLocal) {
  const id = await find(token);
  const pack = s => JSON.stringify(s);
  if (!id) {
    const local = getLocal();
    await call(token, API, { method: "POST", body: JSON.stringify({ description: "영단어30 시험 기록", public: false, files: { [FILE]: { content: pack(local) } } }) });
    return local;
  }
  const file = (await call(token, `${API}/${id}`)).files[FILE];
  let remote = null;
  try { remote = cleanState(JSON.parse(file.truncated ? await (await fetch(file.raw_url, { cache: "no-store" })).text() : file.content)); } catch { /* 아래에서 처리 */ }
  if (!remote) throw new SyncError("저장된 기록 파일을 읽을 수 없어 덮어쓰지 않았습니다");
  const merged = mergeStates(getLocal(), remote);
  if (pack(merged) !== pack(remote))
    await call(token, `${API}/${id}`, { method: "PATCH", body: JSON.stringify({ files: { [FILE]: { content: pack(merged) } } }) });
  return merged;
}
