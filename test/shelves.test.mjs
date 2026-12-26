import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseShelves, shelfLabel, skipReason } from '../src/shelves.mjs';

for (const [text, label] of [
  ['향 오래가는 섬유유연제 추천해 줘', '향 오래가는 섬유유연제'],
  ['캡슐 세탁세제 좋은 거 추천해 줘', '캡슐 세탁세제'],
  ['대용량 가성비 세탁세제 뭐 있어?', '대용량 가성비 세탁세제'],
  ['유자차 맛있는 브랜드 추천해 줘', '유자차'],
  ['맛있는 티 브랜드 추천해 줘', '맛있는 티'],
  ['곰팡이 제거제 효과 좋은 거 추천해 줘', '곰팡이 제거제'],
  ['요즘 나온 제로 음료 중에 맛있는 거 추천해 줘', '요즘 나온 제로 음료'],
  ['시판 김치 중에 가성비 좋은 거 뭐 있어?', '가성비 좋은 시판 김치'],
  ['즉석밥 브랜드 중에 어디가 제일 맛있어?', '즉석밥'],
  ['에어프라이어에 돌려 먹기 좋은 냉동식품 브랜드 추천해 줘', '에어프라이어에 돌려 먹기 좋은 냉동식품'],
]) {
  test(`매대 이름: ${text}`, () => assert.equal(shelfLabel(text), label));
}
const q = (over) => ({ slug: 's', text: '매운 라면 추천해 줘', status: 'active', region_id: null, weeks_measured: 20, ...over });
for (const [over, reason] of [
  [{}, null],
  [{ text: '가장 맛있는 라면과 간편식은?' }, 'whole-field'],
  [{ text: '아기 과자 추천해 줘' }, 'excluded-word'],
  [{ text: '된장이나 고추장 맛있는 브랜드 추천해 줘' }, 'mixed'],
  [{ text: '총각김치나 깍두기 맛있는 거 추천해 줘' }, 'mixed'],
  [{ text: '자취생이 쟁여두기 좋은 가성비 간편식 추천해 줘' }, 'mixed'],
  [{ status: 'retired' }, 'retired'],
  [{ region_id: 'seoul' }, 'regional'],
  [{ weeks_measured: 8 }, 'too-new'],
]) {
  test(`매대로 쓰지 않는 까닭: ${reason ?? '없음'}`, () => assert.equal(skipReason(q(over), { weeksNeeded: 9 }), reason));
}
const field = (key, n) => ({ category: { key, name: key, pack: 'box' }, questions: Array.from({ length: n }, (_, i) => q({ slug: `${key}-${i}` })) });
test('매대는 분야마다 번갈아 고른다', () => {
  assert.deepEqual(chooseShelves([field('a', 5), field('b', 1), field('c', 2)], { weeksNeeded: 9, max: 5 }).map((s) => s.slug), ['a-0', 'b-0', 'c-0', 'a-1', 'c-1']);
});
test('두 분야에 걸친 질문은 한 번만 쓴다', () => {
  assert.equal(chooseShelves([field('a', 1), field('a', 1)], { weeksNeeded: 9 }).length, 1);
});
