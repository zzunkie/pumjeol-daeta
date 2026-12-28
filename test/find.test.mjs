import assert from 'node:assert/strict';
import { test } from 'node:test';
import { find } from '../src/find.mjs';

const index = { shelves: { cola: { label: '제로 음료', path: 's/cola/', names: { a: '제로콜라 라임', b: '콜라', c: '사이다 콜라맛', z: '대타로만 나온 콜라' }, paths: { a: 'a/', c: 'c/', b: 'b/' } } } };
const names = (text) => find(index, text).map((row) => row.name);

test('똑같은 이름, 앞이 맞는 이름, 가운데가 맞는 이름 순으로 놓는다', () => assert.deepEqual(names('콜라'), ['콜라', '제로콜라 라임', '사이다 콜라맛']));
test('띄어쓰기를 달리 써도 찾고, 매대 이름은 품목 뒤에 놓는다', () => assert.deepEqual(names('제 로'), ['제로콜라 라임', '제로 음료']));
test('첫소리만 적어도 찾는다', () => assert.deepEqual(names('ㅅㅇㄷ'), ['사이다 콜라맛']));
test('첫소리 한 글자와 기호만으로는 찾지 않는다', () => {
  assert.deepEqual(names('ㅅ'), []);
  assert.deepEqual(names(' !'), []);
});
