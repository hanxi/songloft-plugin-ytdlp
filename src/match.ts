// 外部点歌（hint）候选评分。纯函数，便于单测。
//
// 分值（阈值 MIN_SCORE 不变）：
//   标题  完全一致 0.6 > 书名号等包裹的片段一致 0.5 > 包含歌名 0.4 > 被歌名包含 0.3
//   歌手  完全一致 0.3 > 部分一致 / 歌手名出现在标题中 0.15
//   扣分  标题含伴奏、翻唱、解说等词且歌名本身不含该词时 -0.2
// 只有歌名时，包含歌名的结果（如「DOUDOU丨《兰若度母》Stage Video」）也能通过阈值；
// 完全一致的标题在同一歌手匹配档位内始终排在前面。

export const MIN_SCORE = 0.4;

export interface SearchHint {
  title?: string;
  artist?: string;
  duration?: number;
}

export interface CandidateScore {
  score: number;
  reasons: string[];
}

/** NFKC 后转小写，去掉空白、标点、符号以及常被当分隔符用的「丨」（U+4E28 是汉字，不在 \p{P} 内）。 */
export function normalizeText(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}丨]+/gu, '');
}

// 书名号、引号、各类括号包裹的片段，用来识别「《歌名》」这类明确标注的歌名。
const QUOTED = /[《〈「『【“"(（\[]([^《》〈〉「」『』【】“”"()（）\[\]]+)[》〉」』】”")）\]]/gu;

// 非目标内容标记。拉丁词按词边界匹配，避免 discover 命中 cover。
const UNWANTED: Array<[string, RegExp]> = [
  ['伴奏', /伴奏/], ['纯音乐', /纯音乐/], ['卡拉ok', /卡拉\s*ok/i], ['karaoke', /karaoke/i],
  ['instrumental', /\binstrumental\b|\binst\b/i], ['off vocal', /off\s*vocal/i],
  ['翻唱', /翻唱/], ['cover', /\bcover\b/i], ['翻弹', /翻弹|翻奏/],
  ['解说', /解说|解读|讲解|reaction|反应视频/i], ['教学', /教学|教程|tutorial/i],
];

function titleScore(title: string, hintTitle: string, reasons: string[]): number {
  const t = normalizeText(title);
  const h = normalizeText(hintTitle);
  if (!t || !h) return 0;
  if (t === h) { reasons.push('title:exact'); return 0.6; }
  for (const m of title.matchAll(QUOTED)) {
    if (normalizeText(m[1]) === h) { reasons.push('title:quoted'); return 0.5; }
  }
  // 单字歌名包含匹配几乎命中一切，不计分。
  if (h.length >= 2 && t.includes(h)) { reasons.push('title:contains'); return 0.4; }
  if (t.length >= 2 && h.includes(t)) { reasons.push('title:contained'); return 0.3; }
  return 0;
}

function artistScore(title: string, artist: string, hintArtist: string, reasons: string[]): number {
  const h = normalizeText(hintArtist);
  if (!h) return 0;
  const a = normalizeText(artist);
  if (a && a === h) { reasons.push('artist:exact'); return 0.3; }
  // a 为空时不能算包含（''.includes 恒为 true 的旧问题）。
  if (a && (a.includes(h) || h.includes(a))) { reasons.push('artist:partial'); return 0.15; }
  // YouTube 等平台的 channel 常是搬运号，歌手名只出现在标题里。
  if (normalizeText(title).includes(h)) { reasons.push('artist:in-title'); return 0.15; }
  return 0;
}

export function scoreCandidate(title: string, artist: string, hint: SearchHint): CandidateScore {
  const reasons: string[] = [];
  let score = 0;
  if (hint.title) score += titleScore(title, hint.title, reasons);
  if (hint.artist) score += artistScore(title, artist, hint.artist, reasons);
  // 完全一致的标题不扣分（歌名本身就叫「xx伴奏」时也不误伤）。
  if (score > 0 && !reasons.includes('title:exact')) {
    const wanted = `${hint.title || ''} ${hint.artist || ''}`;
    const hit = UNWANTED.find(([, re]) => re.test(title) && !re.test(wanted));
    if (hit) { reasons.push(`penalty:${hit[0]}`); score -= 0.2; }
  }
  return { score: Math.round(score * 100) / 100, reasons };
}
