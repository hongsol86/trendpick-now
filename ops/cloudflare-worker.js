// Killi Chart 수집 지킴이 (Cloudflare Worker, 무료)
// 15분마다 깨어나서 사이트의 마지막 수집 시각을 확인하고, 25분 넘게 멈춰 있으면 GitHub Actions 수집을 다시 시작한다.
// 필요한 설정 (Worker → Settings → Variables and Secrets):
//   GH_TOKEN  (Secret) GitHub 세분화 토큰. 저장소 hongsol86/trendpick-now 하나만, 권한은 Actions: Read and write
// 예약 실행 (Worker → Settings → Trigger Events → Cron): */15 * * * *
const REPO = 'hongsol86/trendpick-now';
const SITE = 'https://killichart.com/data/meta.json';
const STALE_MIN = 25;

async function check(env) {
  const r = await fetch(`${SITE}?t=${Date.now()}`, { cf: { cacheTtl: 0 } });
  const meta = r.ok ? await r.json() : { updatedAt: 0 };
  const ageMin = (Date.now() - meta.updatedAt) / 60000;
  if (ageMin < STALE_MIN) return `ok (${ageMin.toFixed(0)}분 전 갱신)`;

  const gh = (path, init = {}) => fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${env.GH_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'killi-watchdog' },
  });
  // 이미 돌고 있거나 대기 중인 수집이 있으면 건드리지 않는다
  const runs = await (await gh('/actions/workflows/collect.yml/runs?per_page=10')).json();
  const busy = (runs.workflow_runs || []).some((x) => x.status !== 'completed');
  if (busy) return `stale ${ageMin.toFixed(0)}분, 하지만 실행 중인 수집이 있음`;
  const d = await gh('/actions/workflows/collect.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main' }) });
  return `stale ${ageMin.toFixed(0)}분 → 수집 재시작 (${d.status})`;
}

export default {
  async scheduled(_event, env, ctx) { ctx.waitUntil(check(env).then(console.log)); },
  // 주소로 직접 열면 지금 상태를 확인할 수 있다
  async fetch(_req, env) { return new Response(await check(env), { headers: { 'content-type': 'text/plain; charset=utf-8' } }); },
};
