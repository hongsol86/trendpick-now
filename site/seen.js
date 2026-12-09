// 본 영상·지난 방문 기록 (이용자 기기의 localStorage에만 저장, 서버로 보내지 않음)
// - 본 영상: 상세 화면을 연 영상. 30일 지나면 잊는다. 최대 3,000개.
// - 지난 방문: 30분 넘게 쉬었다가 다시 오면 새 방문. 직전 방문 때 각 순위 목록에 있던 영상과 비교해 "새로 뜬 영상"을 고른다.
const SEEN = 'kc-seen';
const VISIT = 'kc-visit';
const DAY = 864e5;
const GAP = 30 * 60e3;

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

let seen = read(SEEN, {});
export const isSeen = (id) => id in seen;
export function markSeen(id) {
  if (!id) return;
  seen = read(SEEN, {});
  seen[id] = Date.now();
  const now = Date.now();
  const ids = Object.keys(seen).filter((k) => now - seen[k] < 30 * DAY).sort((a, b) => seen[b] - seen[a]).slice(0, 3000);
  seen = Object.fromEntries(ids.map((k) => [k, seen[k]]));
  write(SEEN, seen);
}

// 방문 기록: { t: 마지막 활동, snaps: 이번 방문에서 본 목록, base: 직전 방문의 목록 }
const visit = read(VISIT, { t: 0, snaps: {}, base: {} });
if (Date.now() - visit.t > GAP) {
  // 새 방문: 지난 방문에서 본 목록을 비교 기준으로 굳힌다 (기준이 없던 목록은 이전 기준 유지)
  visit.base = { ...visit.base, ...visit.snaps };
  visit.snaps = {};
}
visit.t = Date.now();
write(VISIT, visit);

// 이 목록(key)에서 지난 방문 이후 새로 들어온 영상 id 집합. 처음 보는 목록이면 비어 있다.
export function newSince(key, ids) {
  const base = visit.base[key];
  visit.snaps[key] = ids.slice(0, 200);
  visit.t = Date.now();
  // 오래된 목록 기록은 정리 (목록 종류 60개까지)
  for (const o of ['snaps', 'base']) {
    const ks = Object.keys(visit[o]);
    if (ks.length > 60) for (const k of ks.slice(0, ks.length - 60)) delete visit[o][k];
  }
  write(VISIT, visit);
  if (!base) return new Set();
  const had = new Set(base);
  return new Set(ids.filter((id) => !had.has(id)));
}
