import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleShelves } from '../mock/shelves.mjs';
import { buildSnapshot, countFindings, diversityByMethod, validateSnapshot } from '../src/snapshot.mjs';
import { tallyShelf } from '../src/tally.mjs';

const { week, shelves } = await sampleShelves();
const good = buildSnapshot({ week, shelves, kind: 'sample' });
const broken = (change) => {
  const copy = structuredClone(good);
  change(copy, copy.shelves[0]);
  return validateSnapshot(copy).join('\n');
};

test('정상 자료는 검사를 통과한다', () => assert.deepEqual(validateSnapshot(good), []));
test('같은 응답으로 두 번 만들면 결과가 같다', () => {
  assert.equal(JSON.stringify(buildSnapshot({ week, shelves, kind: 'sample' })), JSON.stringify(good));
});
test('화면의 편수가 답을 다시 센 값과 같다', () => {
  for (const shelf of good.shelves) {
    const answers = shelves.find((each) => each.slug === shelf.slug).weeks.slice(-8).flatMap((each) => each.answers);
    assert.equal(shelf.answers, answers.length);
    for (const item of shelf.items) {
      assert.equal(item.answers, answers.filter((ids) => ids.includes(item.id)).length);
      for (const sub of item.subs) assert.equal(sub.together, answers.filter((ids) => ids.includes(item.id) && ids.includes(sub.id)).length);
    }
  }
});
test('기간은 마지막 주를 포함한 여덟 주다', () => {
  assert.deepEqual(good.window, { from: '2026-11-01', to: '2026-12-20', weeks: 8 });
});
test('마지막 주가 다른 매대가 섞이면 만들지 않는다', () => {
  const mixed = structuredClone(shelves);
  mixed[1].weeks.at(-1).week = '2026-12-13';
  assert.throws(() => buildSnapshot({ week, shelves: mixed }), /마지막 주/);
});
test('방법론 버전이 섞이면 만들지 않는다', () => {
  const mixed = structuredClone(shelves);
  mixed[1].weeks.at(-1).methodologyVersion = '8.0';
  assert.throws(() => buildSnapshot({ week, shelves: mixed }), /방법론/);
});
test('주가 모자란 매대가 있으면 만들지 않는다', () => {
  const short = structuredClone(shelves);
  short[0].weeks.shift();
  assert.throws(() => buildSnapshot({ week, shelves: short }), /8주만/);
});
for (const [name, change, message] of [
  ['점수', (_, shelf) => (shelf.items[0].score = 59.5), /공개하지 않는 칸 score/],
  ['순위', (_, shelf) => (shelf.items[0].rank = 1), /공개하지 않는 칸 rank/],
  ['답 원문', (_, shelf) => (shelf.response_text = '원문'), /공개하지 않는 칸 response_text/],
  ['쌍 전체', (_, shelf) => (shelf.edges = []), /공개하지 않는 칸 edges/],
  ['인용 주소', (snapshot) => (snapshot.citations = []), /공개하지 않는 칸 citations/],
  ['다섯 번째 대타', (_, shelf) => shelf.items[0].subs.push({ ...shelf.items[0].subs[0] }), /4개보다 많음/],
  ['매대에 없는 이름으로 채운 자리', (_, shelf) => Object.assign(shelf.items[0], { subs: [], often: ['없는 id'] }), /매대에 없는 이름/],
  ['둘보다 많이 채운 자리', (_, shelf) => (shelf.items[0].often = [shelf.items[1].id]), /채운 이름이 많음/],
  ['편수가 모자란 대타', (_, shelf) => (shelf.items[0].subs[0].together = 2), /답의 수/],
  ['꺾쇠가 든 이름', (_, shelf) => (Object.values(shelf.names)[0].name = '<i>x</i>'), /쓸 수 없는 이름/],
  ['일요일이 아닌 측정 주', (snapshot) => (snapshot.window.to = '2026-12-21'), /일요일/],
  ['다른 길이의 기간', (snapshot) => (snapshot.window.from = '2026-12-13'), /주 수와 다름/],
  ['알 수 없는 자료 종류', (snapshot) => (snapshot.kind = 'demo'), /자료 종류/],
  ['빈 매대 목록', (snapshot) => (snapshot.shelves = []), /하나도 없음/],
]) {
  test(`공개 자료 검사가 잡는다: ${name}`, () => assert.match(broken(change), message));
}
test('가게와 회사 이름은 찾던 이름에도 대타에도 나오지 않는다', () => {
  const swapped = structuredClone(shelves);
  const target = Object.keys(swapped[0].weeks[0].names)[0];
  for (const each of swapped[0].weeks) if (each.names[target]) each.names[target].name = '다이소';
  const shelf = buildSnapshot({ week, shelves: swapped, kind: 'sample' }).shelves[0];
  assert.ok(!Object.values(shelf.names).some((info) => info.name === '다이소'));
});
test('첫 대타가 지난 기간과 다르면 지난 이름을 함께 적는다', () => {
  const changed = good.shelves.flatMap((shelf) => shelf.items.filter((item) => item.previousFirst));
  assert.ok(changed.length > 0);
  assert.ok(changed.every((item) => item.previousFirst !== item.subs[0].id));
});
test('첫 대타와 두 번째로 많이 불린 이름을 견줄 때, 정할 수 없는 매대는 따로 센다', () => {
  const names = { a: { name: '가나' }, b: { name: '다라' }, c: { name: '마바' } };
  const shelf = (slug, items) => ({ slug, items, names });
  const { top } = countFindings([
    shelf('s1', [{ id: 'a', subs: [{ id: 'c' }] }, { id: 'b', subs: [] }]),
    shelf('s2', [{ id: 'a', subs: [{ id: 'b' }] }, { id: 'b', subs: [] }]),
    shelf('s3', [{ id: 'a', subs: [] }, { id: 'b', subs: [] }]),
  ]);
  assert.deepEqual([top.decided, top.undecided, top.notRunnerUp.length], [2, 1, 1]);
});
test('대타가 모자란 이름만 매대에서 많이 나온 이름으로 둘까지 채운다', () => {
  const thin = structuredClone(shelves);
  const names = { a: '가나', b: '다라', c: '마바', d: '사아' };
  for (const each of thin[0].weeks) {
    each.names = Object.fromEntries(Object.entries(names).map(([id, name]) => [id, { name, slug: id }]));
    each.answers = [['a', 'b'], ['a'], ['c'], ['d']];
  }
  const [shelf] = buildSnapshot({ week, shelves: thin, kind: 'sample' }).shelves;
  const of = (id) => shelf.items.find((item) => item.id === id);
  assert.deepEqual([of('a').subs.map((sub) => sub.id), of('a').often], [['b'], ['c']]);
  assert.deepEqual([of('d').subs, of('d').often], [[], ['a', 'b']]);
  assert.ok(good.shelves.flatMap((each) => each.items).every((item) => item.subs.length < 2 || !item.often));
});
test('두 매대에서 첫 대타가 같으면 "바뀐 이름"으로 세지 않는다', () => {
  const shelf = (slug, sub) => ({ slug, items: [{ id: 'a', subs: [{ id: sub }] }], names: { a: { name: '가나' } } });
  const [one, two] = ['food-softdrinks-best-sparkling-water', 'food-softdrinks-best-sparkling-water-2'];
  assert.equal(countFindings([shelf(one, 'b'), shelf(two, 'b')]).reasons.different.length, 0);
  assert.equal(countFindings([shelf(one, 'b'), shelf(two, 'c')]).reasons.different.length, 1);
});
test('화장지와 즉석밥처럼 다른 물건을 파는 매대끼리는 견주지 않는다', () => {
  const shelf = (slug, sub) => ({ slug, items: [{ id: 'a', subs: [{ id: sub }] }], names: { a: { name: '노브랜드' } } });
  const { reasons } = countFindings([shelf('home-paper-transactional-general', 'b'), shelf('food-instant-best-instant-rice', 'c')]);
  assert.deepEqual(reasons, { several: 0, different: [] });
});
test('정렬 방법 셋의 다양성은 0과 1 사이 값이다', () => {
  const values = Object.values(diversityByMethod(shelves[0], ['raw', 'lift', 'closeness']));
  assert.equal(values.length, 3);
  assert.ok(values.every((value) => value > 0 && value <= 1));
});
test('이름별 답의 수는 전체 답의 수를 넘지 않는다', () => {
  const { total, nodes } = tallyShelf(shelves[0].weeks);
  assert.ok([...nodes.values()].every((node) => node.answers <= total));
});
test('흔한 상품은 맛이 다른 이름이 한 답에 여럿 나와도 한 편으로 센다', () => {
  const [shelf] = structuredClone(shelves);
  shelf.slug = 'food-frozen-best-general';
  const last = shelf.weeks.at(-1);
  Object.assign(last.names, { t1: { name: '빙그레 투게더', slug: 't1' }, t2: { name: '투게더 미니', slug: 't2' } });
  last.answers[0].push('t1', 't2');
  last.answers[1].push('t2');
  const [made] = buildSnapshot({ week, shelves: [shelf], kind: 'sample' }).shelves;
  assert.equal(made.common.find(({ id }) => id === 'm-together').answers, 2);
  assert.equal(made.common.find(({ id }) => id === 'm-melona').answers, 0);
});
test('목록에 없는 흔한 상품은 막는다', () => assert.match(broken((_, shelf) => (shelf.common = [{ id: 'x', answers: 1 }])), /목록에 없는 흔한 상품/));
