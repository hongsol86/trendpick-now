import { FRESH_HOURS, FRESH_HALF_LIFE_H } from './config.mjs';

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
    // 유튜브·인스타 집계가 몰려서 갱신되는 탓에 15분 단위 값이 들쭉날쭉하다. 직전 값과 반씩 섞어 완만하게 한다.
    if (prev.v != null) vRecent = 0.5 * vRecent + 0.5 * prev.v;
  }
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
