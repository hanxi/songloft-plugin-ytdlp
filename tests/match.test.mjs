import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { buildSync } = createRequire(require.resolve('@songloft/plugin-builder'))('esbuild');
const code = buildSync({
  entryPoints: [fileURLToPath(new URL('../src/match.ts', import.meta.url))],
  bundle: true, write: false, platform: 'neutral', format: 'esm',
}).outputFiles[0].text;
const { MIN_SCORE, normalizeText, scoreCandidate } = await import(`data:text/javascript,${encodeURIComponent(code)}`);

const score = (title, artist, hint) => scoreCandidate(title, artist, hint).score;

test('normalization folds width, case, whitespace, punctuation and the 丨 separator', () => {
  assert.equal(normalizeText('DOUDOU丨《兰若度母》Stage Video'), 'doudou兰若度母stagevideo');
  assert.equal(normalizeText('Ｈｅｌｌｏ，　世界！'), 'hello世界');
  assert.equal(normalizeText('兰若 度母'), normalizeText('兰若度母'));
});

test('a title-only hint keeps titles that contain the song name', () => {
  assert.ok(score('DOUDOU丨《兰若度母》Stage Video', 'DOUDOU Official', { title: '兰若度母' }) >= MIN_SCORE);
  assert.ok(score('兰若度母 (Official MV)', '', { title: '兰若 度母' }) >= MIN_SCORE);
  assert.ok(score('【MV】兰若度母', 'x', { title: '兰若度母' }) >= MIN_SCORE);
});

test('exact beats quoted beats plain containment', () => {
  const hint = { title: '兰若度母' };
  const exact = score('兰若度母', '', hint);
  const quoted = score('DOUDOU丨《兰若度母》Stage Video', '', hint);
  const contains = score('兰若度母心咒', '', hint);
  assert.ok(exact > quoted && quoted > contains && contains >= MIN_SCORE);
});

test('artist priority is preserved', () => {
  const hint = { title: '单车', artist: '陈奕迅' };
  const exactBoth = score('单车', '陈奕迅', hint);
  const exactTitlePartialArtist = score('单车', '陈奕迅官方频道', hint);
  const containsExactArtist = score('单车合唱版', '陈奕迅', hint);
  const exactTitleOnly = score('单车', '某搬运号', hint);
  assert.ok(exactBoth > exactTitlePartialArtist);
  assert.ok(exactTitlePartialArtist > containsExactArtist);
  assert.ok(containsExactArtist > exactTitleOnly);
  // 歌手只在标题里出现时也加分
  assert.ok(score('陈奕迅 - 单车 Live', '搬运号', hint) > score('单车 Live', '搬运号', hint));
});

test('an empty candidate artist no longer counts as a partial artist match', () => {
  assert.deepEqual(scoreCandidate('无关', '', { title: '单车', artist: '陈奕迅' }), { score: 0, reasons: [] });
});

test('accompaniment, covers and commentary drop below the threshold on a title-only hint', () => {
  const hint = { title: '兰若度母' };
  for (const title of ['兰若度母 伴奏', '兰若度母（翻唱）', '兰若度母 Cover by xx', '兰若度母 歌词解说', '兰若度母 钢琴教学', '兰若度母 Karaoke']) {
    assert.ok(score(title, '', hint) < MIN_SCORE, title);
  }
  assert.ok(score('Discover 兰若度母', '', hint) >= MIN_SCORE, 'cover is matched as a word only');
});

test('the penalty is skipped when the user asked for it or the title is exact', () => {
  assert.ok(score('兰若度母 伴奏', '', { title: '兰若度母伴奏' }) >= MIN_SCORE);
  assert.ok(score('卡农 Cover', '', { title: '卡农 Cover' }) >= MIN_SCORE);
});

test('one-character song names do not match by containment', () => {
  assert.ok(score('下雨天', '', { title: '雨' }) < MIN_SCORE);
  assert.ok(score('雨', '', { title: '雨' }) >= MIN_SCORE);
});
