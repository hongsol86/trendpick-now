import { FRESH_HOURS, FRESH_HALF_LIFE_H, VELOCITY_TAU_H } from './config.mjs';

const HOUR = 3600e3;

// 반응량: 플랫폼마다 지표 성격이 달라 따로 계산한다.
export function reactionYT(v) {
  return (v.views || 0) + 5 * (v.likes || 0) + 10 * (v.comments || 0);
}

export function reactionIG(p) {
  const likes = p.likes ?? 0;
  const comments = p.comments ?? 0;
  if (p.views != null) return p.views + 5 * likes + 15 * comments; // 릴스
  // 사진·캐러셀은 조회수가 없어 좋아요+댓글×3을 쓰고, 릴스와 비슷한 규모로 맞추려 10배 한다.
  // 좋아요를 숨긴 게시물은 댓글만 반영된다.
  return 10 * (likes + 3 * comments);
}

/**
 * 하이프 원점수 = √(최근 속도) × 가속도 × 신선도 ÷ 계정 규모^0.15
 *  - 최근 속도: 직전 수집 대비 시간당 반응 증가량. 처음 본 게시물은 게시 후 평균 속도를 쓴다.
 *  - 가속도: 최근 속도 ÷ 게시 후 평균 속도 (0.3~4). 평소보다 빨리 붙으면 커진다.
 *  - 계정 규모: 구독자·팔로워 수. 큰 계정이 항상 위에 오지 않도록 약하게 나눈다.
 */
export function hype({ platform, reaction, prev, now, publishedAt, followers }) {
  const ageH = Math.max((now - publishedAt) / HOUR, 0.25);
  const vLife = reaction / ageH;
  let vRecent = vLife;
  if (prev && now - prev.t >= 5 * 60e3 && prev.t > publishedAt) {
    vRecent = Math.max(0, reaction - prev.r) / ((now - prev.t) / HOUR);
    // 15분 단위 값은 집계가 몰려서 들쭉날쭉하다. 최근 몇 시간의 흐름으로 평균 낸다.
    if (prev.v != null) vRecent = ema(prev.v, vRecent, (now - prev.t) / HOUR, VELOCITY_TAU_H);
  }
  // 집계 지연으로 15분 사이 숫자가 안 바뀌면 속도가 0이 되어 순위에서 사라진다. 평소 속도의 30%를 바닥으로 둔다.
  vRecent = Math.max(vRecent, 0.3 * vLife);
  const accel = vLife > 0 ? clamp(vRecent / vLife, 0.3, 4) : 1;
  const fresh = freshness(platform, ageH);
  const scale = Math.pow(Math.max(followers || 0, 1000), 0.15);
  return { raw: (Math.sqrt(vRecent) * accel * fresh) / scale, vRecent, accel };
}

export function freshness(platform, ageH) {
  const f = FRESH_HOURS[platform];
  return ageH <= f ? 1 : Math.pow(0.5, (ageH - f) / FRESH_HALF_LIFE_H);
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// 시간 간격을 반영한 지수 이동 평균. dtH가 tauH만큼 지나면 새 값 쪽으로 약 63% 다가간다.
export function ema(prev, next, dtH, tauH) {
  const w = 1 - Math.exp(-dtH / tauH);
  return prev + w * (next - prev);
}
