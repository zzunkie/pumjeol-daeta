import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askMessage, askQuery, parseAsk, parseReply, readSaved, replyMessage, replyQuery } from '../src/share.mjs';

const index = {
  week: '2026-12-20',
  shelves: { softener: { label: '섬유유연제', names: { w: '마바향', a: '가나린', b: '사아결', z: '남남' }, subs: { w: ['a', 'b'], a: [] } } },
};

test('물어보는 링크를 만들고 다시 읽는다', () => {
  const asked = parseAsk(askQuery({ shelf: 'softener', wanted: 'w', choices: ['b', 'a'] }), index);
  assert.equal(asked.wanted.name, '마바향');
  assert.deepEqual(asked.choices.map((choice) => choice.name), ['사아결', '가나린']);
});
test('매대에 아무것도 없어도 물어볼 수 있다', () => {
  assert.deepEqual(parseAsk(askQuery({ shelf: 'softener', wanted: 'w', choices: [] }), index).choices, []);
});
test('답장 링크를 만들고 다시 읽는다', () => {
  assert.equal(parseReply(replyQuery({ shelf: 'softener', wanted: 'w', pick: 'a' }), index).pick.name, '가나린');
  assert.equal(parseReply(replyQuery({ shelf: 'softener', wanted: 'w', pick: 'none' }), index).pick, null);
});
for (const [why, query] of [
  ['빈 주소', ''],
  ['모르는 매대', '?s=nope&i=w&c=a'],
  ['객체에 원래 있는 이름', '?s=constructor&i=w'],
  ['모르는 찾던 이름', '?s=softener&i=nope&c=a'],
  ['대타가 아닌 이름', '?s=softener&i=w&c=z'],
  ['글자를 넣은 선택', '?s=softener&i=w&c=%3Cb%3E'],
  ['같은 선택 두 번', '?s=softener&i=w&c=a&c=a'],
  ['찾던 이름 두 개', '?s=softener&i=w&i=a'],
  ['모르는 칸', '?s=softener&i=w&c=a&memo=hello'],
  ['답장 칸이 섞인 물음', '?s=softener&i=w&c=a&p=a'],
]) {
  test(`물어보는 링크를 거절한다: ${why}`, () => assert.equal(parseAsk(query, index), null));
}
for (const [why, query] of [['고른 이름 없음', '?s=softener&i=w'], ['대타가 아닌 이름', '?s=softener&i=w&p=z'], ['고른 이름 두 개', '?s=softener&i=w&p=a&p=b']]) {
  test(`답장 링크를 거절한다: ${why}`, () => assert.equal(parseReply(query, index), null));
}
test('메시지만 읽어도 답할 수 있다', () => {
  const wanted = { name: '마바향' };
  assert.equal(askMessage({ wanted, choices: [{ name: '가나린' }, { name: '사아결' }] }), '마바향 없대. 매대에 있는 것: 가나린, 사아결. 뭐 살까?');
  assert.equal(askMessage({ wanted, choices: [] }), '마바향 없대. 다른 거 살까, 그냥 갈까?');
  assert.equal(replyMessage({ wanted, pick: { name: '가나린' } }), '마바향 대신 이거 사 와: 가나린');
  assert.equal(replyMessage({ wanted, pick: null }), '마바향 없으면 그냥 와.');
});
const saved = (over) => ({ shelf: 'softener', wanted: { id: 'w', name: '마바향' }, pick: { id: 'b', name: '사아결' }, first: 'b', week: '2026-12-13', ...over });
test('저장한 뒤 첫 대타가 바뀌면 새 이름을 알려 준다', () => {
  const [row] = readSaved([saved()], index);
  assert.deepEqual([row.state, row.nowFirst.name], ['changed', '가나린']);
});
test('같은 주이거나 첫 대타가 그대로면 알리지 않는다', () => {
  assert.equal(readSaved([saved({ week: '2026-12-20' })], index)[0].state, 'same');
  assert.equal(readSaved([saved({ first: 'a' })], index)[0].state, 'same');
});
test('이번 주에 대타가 없어 채운 이름은 첫 대타라고 알리지 않는다', () => {
  const filled = structuredClone(index);
  filled.shelves.softener.alone = ['w'];
  assert.equal(readSaved([saved()], filled)[0].state, 'same');
});
test('이름이 합쳐져 사라져도 저장할 때 적은 이름이 남는다', () => {
  const [row] = readSaved([saved({ wanted: { id: 'merged', name: '옛 이름' } })], index);
  assert.deepEqual([row.state, row.wanted.name], ['missing', '옛 이름']);
});
