// 본 영상 기록 (이용자 기기의 localStorage에만 저장, 서버로 보내지 않음)
// - 본 영상: 상세 화면을 연 영상. 30일 지나면 잊는다. 최대 3,000개.
const SEEN = 'kc-seen';
const DAY = 864e5;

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

// 예전 '지난 방문' 기록은 더 쓰지 않으므로 지운다
try { localStorage.removeItem('kc-visit'); } catch {}
