import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brandFor, buildPrices, compareCommon, compareMarts, readRows } from '../src/prices.mjs';

const HEAD = '상품명,조사일,판매가격,판매업소,제조사,세일여부,원플러스원';
const line = (good, seller, price, date = '2026-11-20') => `${good},${date},${price},${seller},제조사,N,N`;
const many = (good, seller, n, price) => Array.from({ length: n }, (_, i) => line(good, `${seller}${i}점`, price));
const file = (...lines) => [HEAD, ...lines.flat()].join('\r\n');
const priced = { 물: [{ names: ['가샘'], goods: ['가샘 2L', '가샘 500ml'] }, { names: ['나샘', '나샘물'], goods: ['나샘 2L'] }] };

test('따옴표로 감싼 칸의 쉼표를 칸 구분으로 읽지 않는다', () => {
  assert.deepEqual(readRows(file('"가샘 2L(6개,묶음)",2026-11-20,"1200",이마트1점,"주식회사, 샘",N,N')), [{ good: '가샘 2L(6개,묶음)', date: '2026-11-20', price: 1200, seller: '이마트1점' }]);
});
test('칸 이름이 바뀐 파일과 모르는 매장은 받지 않는다', () => {
  assert.throws(() => readRows('상품,가격\n가샘,100'), /칸 이름/);
  assert.throws(() => buildPrices(readRows(file(line('가샘 2L', '새마트1점', 900))), priced), /모르는 매장: 새마트1점/);
});
test('가장 최근 조사일만 쓰고, 한 매장의 여러 용량은 한 번만 센다', () => {
  const prices = buildPrices(readRows(file(
    line('가샘 2L', '이마트1점', 500, '2026-11-06'),
    line('가샘 2L', '이마트1점', 900), line('가샘 500ml', '이마트1점', 400),
    line('가샘 2L', '이마트2점', 1000), line('가샘 2L', '이마트3점', 1500), line('나샘 2L', 'CU(본사)', 1300),
  )), priced);
  assert.equal(prices.date, '2026-11-20');
  assert.deepEqual(prices.places, [{ name: '이마트', kind: 'mart', stores: 3 }, { name: 'CU', kind: 'store', stores: 1 }]);
  assert.deepEqual(brandFor(prices, '물', '가샘').at, { 이마트: { stores: 3, good: '가샘 2L', price: 1000 } });
  assert.equal(brandFor(prices, '물', '나샘물').at.CU.price, 1300);
  assert.equal(brandFor(prices, '커피', '가샘'), undefined);
});
test('AI 답이 많은 상표보다 10곳 넘게 조사된 상표가 있을 때만 다르다고 본다', () => {
  const shelves = [{ slug: '물맛', group: '물', rows: [{ id: 'a', name: '가샘', answers: 30 }, { id: 'b', name: '나샘', answers: 5 }, { id: 'c', name: '다샘', answers: 4 }] }];
  const compare = (n) => compareMarts(buildPrices(readRows(file(many('가샘 2L', '이마트', 3, 900), many('나샘 2L', '이마트', n, 800), line('나샘 2L', 'CU(본사)', 900))), priced), shelves);
  assert.equal(compare(12).different.length, 0);
  const { marts, compared, different } = compare(13);
  assert.deepEqual([marts, compared.length, different.length], [13, 1, 1]);
  assert.deepEqual(different[0].rows.map(({ name, answers, stores }) => [name, answers, stores]), [['가샘', 30, 3], ['나샘', 5, 13]]);
});
test('마트 절반이 넘는 곳에서 조사됐는데 답 열 편에 한 편이 안 되면 드문 상품이다', () => {
  const prices = buildPrices(readRows(file(many('가샘 2L', '이마트', 40, 900), many('나샘 2L', '이마트', 21, 800))), priced);
  const row = (name, answers) => ({ slug: '물맛', id: name, name, group: '물', answers, total: 50 });
  const { marts, half, rare } = compareCommon(prices, [row('가샘', 5), row('나샘', 4), row('다샘', 0)]);
  assert.deepEqual([marts, half.map(({ name }) => name), rare.map(({ name }) => name)], [40, ['가샘', '나샘'], ['나샘']]);
});
