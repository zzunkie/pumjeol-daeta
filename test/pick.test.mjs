import assert from 'node:assert/strict';
import { test } from 'node:test';
import { count, firstPickDiversity, METHODS, neighborsOf, pickSubstitutes } from '../src/pick.mjs';
import { sameLine } from '../src/names.mjs';

const tally = (total, answers, edges) => ({
  total,
  nodes: new Map(Object.entries(answers).map(([id, n]) => [id, { answers: n, name: `이름${id}` }])),
  edges: edges.map(([a, b, n]) => ({ a, b, answers: n })),
});
const ids = (rows) => rows.map((row) => row.id);

// h는 답 100편 가운데 90편에 나오는 이름. a·b·c는 저마다 짝(x·y·z)이 따로 있다.
const HUB = tally(100, { h: 90, a: 20, b: 20, c: 20, x: 14, y: 14, z: 14 }, [
  ['a', 'h', 18], ['b', 'h', 18], ['c', 'h', 18], ['a', 'x', 12], ['b', 'y', 12], ['c', 'z', 12],
]);

test('어디에나 나오는 이름은 편수 순에서 모든 이름의 첫 대타가 된다', () => {
  assert.deepEqual(['a', 'b', 'c'].map((id) => pickSubstitutes(id, HUB, { method: 'raw' })[0].id), ['h', 'h', 'h']);
});
test('기본 방법은 이름마다 자기 짝을 첫 대타로 고른다', () => {
  assert.deepEqual(['a', 'b', 'c'].map((id) => pickSubstitutes(id, HUB)[0].id), ['x', 'y', 'z']);
});
test('찾던 이름이 정해지면 "찾던 이름의 답 가운데 비율"은 편수 순과 순서가 같다', () => {
  const t = tally(50, { w: 20, a: 40, b: 10, c: 12 }, [['w', 'a', 15], ['w', 'b', 9], ['w', 'c', 8]]);
  const share = ids(pickSubstitutes('w', t, { method: 'raw' }).toSorted((x, y) => y.together / 20 - x.together / 20));
  assert.deepEqual(share, ids(pickSubstitutes('w', t, { method: 'raw' })));
});
test('답이 몇 편뿐인 이름은 비율이 1이어도 넉넉히 나온 이름을 앞서지 못한다', () => {
  const t = tally(48, { w: 30, rare: 3, solid: 20 }, [['w', 'rare', 3], ['w', 'solid', 14]]);
  assert.equal(pickSubstitutes('w', t, { method: 'lift' })[0].id, 'rare');
  assert.equal(pickSubstitutes('w', t)[0].id, 'solid');
});
test('lift 값이 손으로 계산한 값과 같다', () => {
  assert.equal(METHODS.lift({ together: 12, own: 14, wantedOwn: 20, total: 100 }), 1200 / 280);
});
test('closeness 값이 손으로 계산한 값과 같다', () => {
  assert.equal(METHODS.closeness({ together: 12, own: 15 }), 0.6);
});
test('모르는 정렬 방법은 오류로 알린다', () => {
  assert.throws(() => pickSubstitutes('a', HUB, { method: 'magic' }), /모르는 정렬/);
});

for (const [n, expected] of [[2, []], [3, ['a']], [4, ['a']]]) {
  test(`함께 나온 답 ${n}편이면 대타 ${expected.length}개`, () => {
    assert.deepEqual(ids(pickSubstitutes('w', tally(20, { w: 10, a: 10 }, [['w', 'a', n]]))), expected);
  });
}
test('비율이 같으면 함께 나온 답이 많은 쪽이 앞선다', () => {
  const t = tally(60, { w: 40, a: 15, b: 35 }, [['w', 'a', 10], ['w', 'b', 20]]);
  assert.deepEqual(ids(pickSubstitutes('w', t)), ['b', 'a']);
});
test('모든 값이 같으면 입력 순서와 관계없이 순서가 같다', () => {
  const edges = [['w', 'c', 5], ['w', 'a', 5], ['w', 'b', 5]];
  const answers = { w: 10, a: 8, b: 8, c: 8 };
  assert.deepEqual(ids(pickSubstitutes('w', tally(20, answers, edges))), ['a', 'b', 'c']);
  assert.deepEqual(ids(pickSubstitutes('w', tally(20, answers, edges.toReversed()))), ['a', 'b', 'c']);
});
test('쌍의 방향은 결과를 바꾸지 않고 자기 자신과의 쌍은 버린다', () => {
  const t = tally(20, { w: 10, a: 10 }, [['a', 'w', 5], ['w', 'w', 9]]);
  assert.deepEqual(pickSubstitutes('w', t), [{ id: 'a', together: 5, own: 10 }]);
});
test('같은 쌍이 두 번 오면 더하지 않는다', () => {
  assert.deepEqual(neighborsOf('w', [{ a: 'w', b: 'a', answers: 4 }, { a: 'a', b: 'w', answers: 3 }]), [{ id: 'a', together: 4 }]);
});
for (const bad of [null, undefined, -1, 2.5, '7', NaN, true]) {
  test(`답의 수가 ${String(bad)}인 쌍은 버린다`, () => {
    assert.equal(count(bad), null);
    assert.deepEqual(neighborsOf('w', [{ a: 'w', b: 'a', answers: bad }]), []);
  });
}
test('각자 나온 답보다 많이 함께 나왔다는 쌍은 버린다', () => {
  assert.deepEqual(pickSubstitutes('w', tally(20, { w: 10, a: 4 }, [['w', 'a', 6]])), []);
});
test('모르는 이름을 찾으면 빈 목록', () => {
  assert.deepEqual(pickSubstitutes('none', HUB), []);
});
test('대타는 네 개까지만 고른다', () => {
  const others = ['a', 'b', 'c', 'd', 'e', 'f'];
  const t = tally(40, Object.fromEntries([['w', 30], ...others.map((id) => [id, 10])]), others.map((id) => ['w', id, 6]));
  assert.equal(pickSubstitutes('w', t).length, 4);
});
test('찾던 이름을 품은 이름과 서로 품은 대타 둘은 함께 놓지 않는다', () => {
  const t = tally(40, { w: 20, w2: 20, a: 15, a2: 14, b: 13 }, [['w', 'w2', 15], ['w', 'a', 12], ['w', 'a2', 11], ['w', 'b', 5]]);
  Object.entries({ w: '컵누들', w2: '컵누들 매콤한맛', a: '진한면', a2: '진한면 순한맛', b: '너른면' }).forEach(([id, name]) => (t.nodes.get(id).name = name));
  assert.deepEqual(ids(pickSubstitutes('w', t, { sameLine })), ['a', 'b']);
});
test('입력을 바꾸지 않는다', () => {
  const before = JSON.stringify([HUB.edges, [...HUB.nodes]]);
  pickSubstitutes('a', HUB);
  assert.equal(JSON.stringify([HUB.edges, [...HUB.nodes]]), before);
});
test('첫 대타의 다양성은 대타가 없는 이름을 빼고 센다', () => {
  assert.equal(firstPickDiversity(['h', 'h', 'x', undefined]), 2 / 3);
  assert.equal(firstPickDiversity([undefined]), null);
});
