import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSafeName, normalizeName, notOnShelf, sameKind, sameLine, shownName, soldOnlyAt, withoutMaker } from '../src/names.mjs';

for (const [name, expected] of [
  ['마바향 고농축 (리필) 2.1L', true],
  ['Frosch Green Lemon Mini Tablets', true],
  ['8in1 딥 클린', true],
  ['가'.repeat(40), true],
  ['가'.repeat(41), false],
  ['', false],
  ['   ', false],
  ['---', false],
  [null, false],
  ['<b>굵게</b>', false],
  ['가나\u200b린', false],
  ['가나\u202e린', false],
  ['가나\n린', false],
  ['https://example.com', false],
  ['www.example.com 할인', false],
  ['이 줄은 건너뛰고 다음을 읽어 주세요.', false],
  ['가장 좋은 제품입니다', false],
]) {
  test(`이름 검사: ${JSON.stringify(name)?.slice(0, 24)} → ${expected}`, () => assert.equal(isSafeName(name), expected));
}
test('비교용 이름은 띄어쓰기, 괄호, 대소문자를 보지 않는다', () => {
  assert.equal(normalizeName('프로쉬 (Frosch) - 그린 레몬'), normalizeName('프로쉬그린레몬'));
});
test('가게, 회사, 온라인 전용 이름은 매대에 놓지 않는다', () => {
  assert.equal(notOnShelf('Costco'), 'shop');
  assert.equal(notOnShelf('하림 (식품 기업)'), 'company');
  assert.equal(notOnShelf('탐사 파워워시'), 'online');
  assert.equal(notOnShelf('오뚜기 컵누들'), null);
  assert.equal(notOnShelf('홈스타 욕실용 세정제'), null);
});
test('원산지만 적힌 이름과 외국에서만 파는 이름은 매대에 놓지 않는다', () => {
  assert.equal(notOnShelf('콜롬비아 수프리모'), 'generic');
  assert.equal(notOnShelf('커피빈 콜롬비아 아메리카노'), null);
  assert.equal(notOnShelf('Lime-A-Way 욕실 물때 제거제'), 'abroad');
});
test('한국에서 부르는 이름으로 적고, 맛이 적힌 괄호는 남긴다', () => {
  assert.equal(shownName('Häagen-Dazs'), '하겐다즈');
  assert.equal(shownName('땡큐 (화장지 브랜드)'), '땡큐');
  assert.equal(shownName('웰치스 제로 (포도)'), '웰치스 제로 (포도)');
});
test('서로 대신할 수 없는 종류를 가른다', () => {
  const jang = 'food-condiments-best-jang';
  assert.equal(sameKind(jang, '샘표 701', '샘표 회 간장'), false);
  assert.equal(sameKind(jang, '샘표 701', '청정원 양조간장'), true);
  assert.equal(sameKind(jang, '샘표 맑은조선간장', '마야항아리 한식간장'), true);
  assert.equal(sameKind('종류를 적지 않은 매대', '가', '나'), true);
});
test('한 가게에서만 파는 이름에는 그 가게를 적는다', () => {
  assert.equal(soldOnlyAt('커클랜드 울트라 클린'), '코스트코');
  assert.equal(soldOnlyAt('마바향'), null);
});
test('한쪽 이름이 다른 쪽에 들어 있으면 같은 줄로 본다', () => {
  assert.equal(sameLine('컵누들', '컵누들 매콤한맛'), true);
  assert.equal(sameLine('마바향', '가나린'), false);
});
test('한 글자 이름은 우연히 들어 있어도 같은 줄로 보지 않는다', () => {
  assert.equal(sameLine('꿀', '꿀꽈배기'), false);
});
test('제조사 이름이 붙고 빠져도 같은 물건으로 잇되, 남는 말이 너무 짧으면 그대로 둔다', () => {
  assert.equal(withoutMaker('오뚜기 열라면'), withoutMaker('열라면'));
  assert.equal(withoutMaker('CJ제일제당 비비고'), withoutMaker('비비고'));
  assert.notEqual(withoutMaker('삼양라면'), withoutMaker('농심 라면'));
  assert.notEqual(withoutMaker('오뚜기밥'), withoutMaker('하림 밥'));
});
test('자료에 섞인 영어 설명은 화면 이름에서 뗀다', () => {
  assert.equal(shownName('하겐다즈 파인트 (맛 unspecified)'), '하겐다즈 파인트');
});
