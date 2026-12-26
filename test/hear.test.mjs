import assert from 'node:assert/strict';
import { test } from 'node:test';
import { announce, hear, spoken } from '../src/hear.mjs';

test('있다는 말과 없다는 말을 가려 듣는다', () => {
  for (const said of ['있어', '어 있어요', '여기 있네', '응', '네', '보여']) assert.equal(hear(said), 'yes', said);
  for (const said of ['없어', '없네', '아니 없는데', '안 보여', '아니네', '아니요']) assert.equal(hear(said), 'no', said);
  for (const said of ['', '음', '잠깐만', '대타 트레비']) assert.equal(hear(said), null, said);
});
test('말을 고치면 마지막에 한 말을 따른다', () => {
  assert.equal(hear('없어 아 있어'), 'yes');
  assert.equal(hear('있어 아니 없어'), 'no');
});
test('부를 때는 괄호 안의 설명과 기호를 읽지 않는다', () => {
  assert.equal(spoken('비비고 (CJ) 왕교자'), '비비고 왕교자');
  assert.equal(spoken('벤&제리스'), '벤 앤 제리스');
  assert.equal(announce('초정탄산수', '트레비', true), '초정탄산수 대신, 대타. 트레비.');
});
