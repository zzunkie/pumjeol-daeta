import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isWeekStart, mergeSameNames, reduceWeek, tallyShelf, weeksBack } from '../src/tally.mjs';

const body = (over = {}) => ({
  question: { slug: 'q1' },
  week_start: '2026-12-20',
  methodology_version: '7.2',
  responses: [
    { status: 'ok', week_start: '2026-12-20', response_text: '비밀 원문', entities: [{ id: 'a', slug: 'a', name: '가' }, { id: 'b', slug: 'b', name: '나' }, { id: 'a', slug: 'a', name: '가' }], citations: [{ url: 'https://x.test' }] },
    { status: 'ok', week_start: '2026-12-20', entities: [{ id: 'a', slug: 'a', name: '가' }] },
    { status: 'failed', entities: [{ id: 'b', slug: 'b', name: '나' }] },
    { status: 'empty', entities: [] },
  ],
  ...over,
});
const ask = { slug: 'q1', week: '2026-12-20' };

test('답이 나온 응답만 세고, 한 답에 두 번 나온 이름은 한 번으로 센다', () => {
  assert.deepEqual(reduceWeek(body(), ask).answers, [['a', 'b'], ['a']]);
});
test('답 원문과 인용 주소는 남기지 않는다', () => {
  const text = JSON.stringify(reduceWeek(body(), ask));
  assert.doesNotMatch(text, /비밀|x\.test|response_text|citations/);
});
test('요청과 다른 주의 응답은 거절한다', () => {
  assert.throws(() => reduceWeek(body({ week_start: '2026-12-13' }), ask), /다른 주/);
});
test('응답 안에 다른 주가 섞이면 거절한다', () => {
  assert.throws(() => reduceWeek(body({ responses: [{ status: 'ok', week_start: '2026-12-13', entities: [] }] }), ask), /섞임/);
});
test('다른 질문의 응답은 거절한다', () => {
  assert.throws(() => reduceWeek(body({ question: { slug: 'q2' } }), ask), /다른 질문/);
});
test('모양이 이상한 이름은 세지 않는다', () => {
  const week = reduceWeek(body({ responses: [{ status: 'ok', entities: [{ id: 'x', slug: 'x', name: '<script>' }, { id: 'y', slug: 'y', name: '다' }] }] }), ask);
  assert.deepEqual(week.answers, [['y']]);
});
test('여러 주의 답을 이어 이름과 쌍을 센다', () => {
  const week = reduceWeek(body(), ask);
  const { total, nodes, edges } = tallyShelf([week, week]);
  assert.equal(total, 4);
  assert.equal(nodes.get('a').answers, 4);
  assert.equal(nodes.get('b').answers, 2);
  assert.deepEqual(edges, [{ a: 'a', b: 'b', answers: 2 }]);
});
test('표기만 다른 이름은 합치고, 한 답에 둘 다 나와도 한 번으로 센다', () => {
  const names = { a: { name: '매그넘', slug: 'a' }, b: { name: '마그넘', slug: 'b' }, c: { name: '제로 (포도)', slug: 'c' }, d: { name: '제로 (사과)', slug: 'd' } };
  const { nodes, edges } = tallyShelf(mergeSameNames([{ names, answers: [['a', 'b', 'c'], ['a'], ['b', 'd']] }]));
  assert.deepEqual([...nodes].map(([id, { answers }]) => [id, answers]), [['a', 3], ['c', 1], ['d', 1]]);
  assert.equal(edges.length, 2);
});
test('제조사가 붙은 이름은 붙지 않은 이름이 같은 매대에 있을 때만 합친다', () => {
  const names = { a: { name: '열라면', slug: 'a' }, b: { name: '오뚜기 열라면', slug: 'b' }, c: { name: '오뚜기 진라면', slug: 'c' }, d: { name: '핵열라면', slug: 'd' } };
  const { nodes } = tallyShelf(mergeSameNames([{ names, answers: [['a', 'c'], ['b'], ['a', 'd']] }]));
  assert.deepEqual([...nodes].map(([id, { answers }]) => [id, answers]), [['a', 3], ['c', 1], ['d', 1]]);
});
test('표기가 바뀌면 최근 주의 이름을 쓴다', () => {
  const old = { answers: [['a']], names: { a: { name: '옛 이름', slug: 'a' } } };
  const now = { answers: [['a']], names: { a: { name: '새 이름', slug: 'a' } } };
  assert.equal(tallyShelf([old, now]).nodes.get('a').name, '새 이름');
});
for (const [value, expected] of [['2026-12-20', true], ['2026-12-21', false], ['2026-02-30', false], ['20261220', false], [null, false]]) {
  test(`측정 주 ${value} → ${expected}`, () => assert.equal(isWeekStart(value), expected));
}
test('주를 거슬러 세면 해가 바뀌어도 일요일이 이어진다', () => {
  assert.deepEqual(weeksBack('2027-01-03', 3), ['2026-12-20', '2026-12-27', '2027-01-03']);
});
