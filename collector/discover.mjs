// 채널 찾기: 나라별 '구독자 많은 채널' 전체 순위를 만들기 위해 유튜브 검색으로 채널을 계속 모은다.
// 유튜브 API에는 '나라별 구독자 순 채널 목록'이 없어서, 나라·언어를 지정한 채널 검색(1회 100유닛, 50개)을
// 하루 DISC_DAILY번 나눠 돌리며 찾은 채널을 state.ytSubs에 쌓는다. 구독자 수는 run.mjs가 하루 한 번 갱신한다.
import { readFileSync } from 'node:fs';
import { searchChannels, fetchFeaturedChannels } from './youtube.mjs';

export const LANG_OF = { KR: 'ko', US: 'en', JP: 'ja' };
const DISC_DAILY = 12; // 하루 검색 횟수 (1,200유닛). 검색은 비싸고(100유닛) 잘 안 잡혀서, 아래 '추천 채널 따라가기'가 주력이다.
const PAGES = 4; // 검색어 하나당 최대 4쪽(200개)
// 첫 검색어 ''는 검색어 없이 그 나라·언어에서 조회수가 많은 채널 순
const QUERIES = {
  ko: ['', '음악', '먹방', '게임', '예능', '뉴스', '브이로그', '키즈', '뷰티', '스포츠', '축구', '야구', '아이돌', '케이팝', '드라마', '영화', '요리', '여행', '리뷰', '코미디', '교육', '공부', '경제', '주식', '부동산', '자동차', '테크', '운동', '패션', '반려동물', '커플', '가족', '애니', '웹툰', '일상', 'ASMR', '댄스', '커버', '시사', '역사'],
  en: ['', 'music', 'gaming', 'vlog', 'comedy', 'news', 'kids', 'beauty', 'makeup', 'sports', 'nfl', 'nba', 'football', 'podcast', 'movies', 'trailer', 'cooking', 'food', 'travel', 'review', 'tech', 'science', 'education', 'finance', 'cars', 'fitness', 'fashion', 'pets', 'family', 'prank', 'challenge', 'animation', 'minecraft', 'fortnite', 'asmr', 'dance', 'cover', 'hip hop', 'country music', 'politics'],
  ja: ['', '音楽', 'ゲーム', 'ゲーム実況', 'お笑い', 'ニュース', 'vlog', 'キッズ', 'メイク', 'スポーツ', '野球', 'サッカー', 'アイドル', 'アニメ', '歌ってみた', 'vtuber', '料理', '旅行', 'レビュー', '検証', '教育', '勉強', '経済', '投資', '車', 'ガジェット', '筋トレ', 'ファッション', 'ペット', '猫', '犬', 'カップル', '家族', '日常', 'asmr', 'ダンス', '映画', 'ドラマ', '釣り', 'キャンプ'],
};

// 한 번 실행에 검색 1번. 나라를 돌아가며, 검색어마다 4쪽까지 넘긴 뒤 다음 검색어로 간다.
export async function discoverChannels(state, now) {
  const d = (state.disc ||= { day: '', used: 0, turn: 0, cur: {} });
  const day = new Date(now).toISOString().slice(0, 10);
  if (d.day !== day) Object.assign(d, { day, used: 0 });
  if (d.used >= DISC_DAILY) return 0;
  const ccs = Object.keys(LANG_OF);
  const cc = ccs[d.turn++ % ccs.length];
  const lang = LANG_OF[cc];
  const cur = (d.cur[cc] ||= { qi: 0, page: 0, token: '', round: 0 });
  const qs = QUERIES[lang];
  const order = cur.round % 2 ? 'relevance' : 'viewCount';
  d.used++;
  const { ids, next } = await searchChannels(cc, lang, qs[cur.qi], order, cur.token);
  for (const id of ids) {
    const s = (state.ytSubs[id] ||= {});
    (s.found ||= {})[cc] = now;
  }
  cur.page++;
  if (next && cur.page < PAGES) cur.token = next;
  else {
    Object.assign(cur, { page: 0, token: '' });
    if (++cur.qi >= qs.length) Object.assign(cur, { qi: 0, round: cur.round + 1 });
  }
  return ids.length;
}

// 이 채널이 이 나라 채널인가: 채널이 밝힌 국가 → 기본 언어 → 그 나라 검색·차트에서 발견 순으로 판단
export function belongsTo(s, cc, now, recentMs) {
  if (s.country) return s.country === cc;
  if (s.lang) return s.lang.toLowerCase().startsWith(LANG_OF[cc]);
  return !!(s.found?.[cc] || (s.seen?.[cc] && now - s.seen[cc] <= recentMs));
}

// 시작점 채널: 나라별 구독자 상위 채널을 한 번 넣어 둔다 (구독자 수는 run.mjs가 갱신)
const SEEDS = JSON.parse(readFileSync(new URL('./seed-channels.json', import.meta.url)));
export function seedChannels(state, now) {
  let n = 0;
  for (const cc of Object.keys(LANG_OF))
    for (const id of SEEDS[cc] || []) {
      const s = (state.ytSubs[id] ||= {});
      if (!s.found?.[cc]) { (s.found ||= {})[cc] = now; n++; }
    }
  return n;
}

// 추천 채널 따라가기: 구독자 많은 채널부터, 그 채널이 추천하는 채널을 모은다 (채널 1개당 1유닛).
// 따라가서 찾은 채널은 found.x로 표시 → 채널이 밝힌 국가·언어가 맞을 때만 그 나라 순위에 들어간다.
const CRAWL_AGAIN = 30 * 864e5;
export async function crawlFeatured(state, now, max) {
  const cands = Object.entries(state.ytSubs)
    .filter(([, s]) => (s.n || 0) >= 50000 && (!s.cr || now - s.cr > CRAWL_AGAIN)
      && Object.keys(LANG_OF).some((cc) => belongsTo(s, cc, now, 8 * 864e5)))
    .sort((a, b) => (b[1].n || 0) - (a[1].n || 0))
    .slice(0, max);
  let added = 0;
  for (const [id, s] of cands) {
    s.cr = now;
    for (const c of await fetchFeaturedChannels(id)) {
      if (state.ytSubs[c]) continue;
      state.ytSubs[c] = { found: { x: now } };
      added++;
    }
  }
  return { crawled: cands.length, added };
}
