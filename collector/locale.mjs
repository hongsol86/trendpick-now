// 이 영상이 그 나라 영상인가.
//
// 유튜브 API의 조회수(viewCount)는 전 세계 합계다. 나라별 조회수는 영상 주인만 볼 수 있고(유튜브 애널리틱스),
// 남의 영상은 어떤 API로도 받을 수 없다. 그런데 한국 인기 차트(regionCode=KR)에는 인도 예고편·미스터비스트처럼
// 전 세계에서 뜬 영상도 섞여 들어오고, 이런 영상은 전 세계 조회수가 수천만이라 한국 영상들을 밀어내고 1위가 된다.
//
// 그래서 한국·일본 순위에는 "그 나라 말로 만든 영상"만 넣는다. 이런 영상의 조회수는 대부분 그 나라에서 나온다.
// 미국은 영어가 전 세계 공용이라 이 방법으로 가를 수 없어 거르지 않는다.
//
// 판단 근거 (하나라도 맞으면 그 나라 영상):
//   1) 제목·채널 이름에 그 나라 글자(한글 / 일본 가나)
//   2) 영상의 오디오 언어·기본 언어가 그 나라 말
//   3) 채널이 밝힌 국가·기본 언어가 그 나라
//   4) 설명·태그에 그 나라 글자 (영어 제목 케이팝 뮤비 등)
//   5) 자동 생성 '- Topic' 음원: 그 나라 음원 유통사가 올린 것

const RULES = {
  KR: {
    lang: 'ko',
    script: /[가-힣ㄱ-ㅎㅏ-ㅣ]/,
    labels: /kakao|genie music|dreamus|stone music|nhn bugs|yg plus|danal|mirrorball|music&new|loen|cj e&m|mnet|neowiz|fluxus|windmill|warner music korea|sony music entertainment korea|universal music korea|hybe|sm entertainment|jyp|starship|kt music|interpark/i,
  },
  JP: {
    lang: 'ja',
    script: /[ぁ-ゟ゠-ヿ「」『』]/,
    labels: /sony music (labels|associated|records|japan)|avex|universal music llc|victor entertainment|pony canyon|king records|toy'?s factory|lantis|warner music japan|being inc|tunecore japan|nextone|ki\/oon|for life music|teichiku|nippon columbia|tokuma japan|bandai namco music|aniplex/i,
  },
};

export const FILTERED_COUNTRIES = Object.keys(RULES);

// item: 수집한 영상(m). ch: state.ytSubs[채널ID] (없으면 {}).
// 예전에 저장된 영상에는 언어·설명 정보가 없어서 제목·채널 정보로만 판단한다 (다음 수집 때 채워진다).
export function isLocal(item, ch, cc) {
  const r = RULES[cc];
  if (!r) return true;
  const L = (x) => typeof x === 'string' && x.toLowerCase().startsWith(r.lang);
  if (r.script.test(`${item.title || ''} ${item.author || ''}`)) return true;
  if (L(item.audioLang) || L(item.lang)) return true;
  if (ch?.country === cc || (!ch?.country && L(ch?.lang))) return true;
  if (item.scr?.includes(r.lang)) return true;
  if (item.prov && r.labels.test(item.prov)) return true;
  // 언어 정보가 없던 예전 기록의 자동 생성 음원('- Topic')은 판단할 수 없어 남겨 둔다.
  // 차트에 다시 잡히면 새 정보로 판단되고, 아니면 31일 안에 기록에서 지워진다.
  if (!item.lc && / - Topic$/.test(item.author || '') && !ch?.country) return true;
  return false;
}

// 설명·태그에서 판단에 필요한 것만 뽑아 둔다 (설명 전체를 저장하면 상태 파일이 너무 커진다).
export function localeHints(snippet) {
  const text = `${snippet.description || ''} ${(snippet.tags || []).join(' ')}`;
  const scr = Object.values(RULES).filter((r) => r.script.test(text)).map((r) => r.lang);
  const prov = /Provided to YouTube by ([^\n]+)/.exec(snippet.description || '')?.[1]?.trim().slice(0, 60) || null;
  return { scr: scr.length ? scr : undefined, prov: prov || undefined };
}
