import { withoutMaker } from './names.mjs';

/** 자료에서 CU, GS25, 세븐일레븐은 전국 점포가 "본사" 한 줄이다. 매장 수를 셀 때 다른 곳과 섞지 않는다. */
const PLACES = [
  ['이마트', /^이마트/, 'mart'],
  ['롯데슈퍼', /^롯데슈퍼/, 'mart'],
  ['GS더프레시', /^GS더프레시/, 'mart'],
  ['농협', /^\(주\)농협/, 'mart'],
  ['현대백화점', /^현대백화점/, 'department'],
  ['신세계백화점', /^신세계백화점/, 'department'],
  ['CU', /^CU\(본사\)/, 'store'],
  ['GS25', /^GS25\(본사\)/, 'store'],
  ['세븐일레븐', /^세븐일레븐\(본사\)/, 'store'],
];
const HEADER = '상품명,조사일,판매가격,판매업소';

/** 따옴표로 감싼 칸이 있는 CSV 한 줄 */
const cells = (line) => [...line.matchAll(/(?:"((?:[^"]|"")*)"|([^,]*))(?:,|$)/g)].map(([, quoted, plain]) => (quoted ?? plain).replaceAll('""', '"').trim());

export function readRows(text) {
  const [head, ...lines] = text.replace(/^\ufeff/, '').trim().split(/\r?\n/);
  if (!head.startsWith(HEADER)) throw new Error('가격 파일의 칸 이름이 달라졌습니다.');
  return lines.map((line) => {
    const [good, date, price, seller] = cells(line);
    return { good, date, price: Number(price), seller };
  });
}

const median = (values) => values.toSorted((x, y) => x - y)[Math.floor((values.length - 1) / 2)];

/**
 * 가장 최근 조사일의 값만 쓴다. 상표 하나의 여러 용량은 매장 수를 셀 때 합친다.
 * at: 매장 종류마다 { stores: 하나라도 값이 조사된 매장 수, good: 값을 보여 줄 상품, price: 그 상품의 가운데 값 }
 */
export function buildPrices(rows, priced) {
  const date = rows.reduce((last, row) => (row.date > last ? row.date : last), '');
  const now = rows.filter((row) => row.date === date && row.price > 0);
  const placeOf = (seller) => PLACES.find(([, pattern]) => pattern.test(seller))?.[0];
  const unknown = new Set(now.map((row) => row.seller).filter((seller) => !placeOf(seller)));
  if (unknown.size) throw new Error(`모르는 매장: ${[...unknown].slice(0, 5).join(', ')}`);
  const count = (list) => new Set(list.map((row) => row.seller)).size;
  const byPlace = Map.groupBy(now, (row) => placeOf(row.seller));
  const places = PLACES.filter(([name]) => byPlace.has(name)).map(([name, , kind]) => ({ name, kind, stores: count(byPlace.get(name)) }));
  const brands = Object.entries(priced).flatMap(([group, list]) =>
    list.map(({ names, goods }) => {
      const at = {};
      for (const { name: place } of places) {
        const found = byPlace.get(place).filter((row) => goods.includes(row.good));
        const good = goods.find((each) => found.some((row) => row.good === each));
        if (good) at[place] = { stores: count(found), good, price: median(found.filter((row) => row.good === good).map((row) => row.price)) };
      }
      return { group, names, at };
    }),
  );
  return { date, places, brands: brands.filter((brand) => Object.keys(brand.at).length) };
}

/** 매대의 품목 이름에 맞는 상표. config/priced.json에 적은 짝만 잇고, 앞에 제조사가 붙었는지는 가리지 않는다. */
export const brandFor = (prices, group, name) => prices?.brands.find((brand) => brand.group === group && brand.names.some((each) => withoutMaker(each) === withoutMaker(name)));

/** 대형마트와 슈퍼에서 값이 조사된 매장 수 */
export const inMarts = (prices, brand) => prices.places.filter((place) => place.kind === 'mart').reduce((sum, place) => sum + (brand.at[place.name]?.stores ?? 0), 0);

export const allMarts = (prices) => prices.places.filter((place) => place.kind === 'mart').reduce((sum, place) => sum + place.stores, 0);

export const CLEARLY = 10; // 매장 수가 이만큼은 달라야 다르다고 본다.

/** 매대마다 AI 답에 많이 나온 상표가 마트에서도 값이 많이 조사됐는지 견준다. shelves: { slug, group, rows: [{ id, name, answers }] } */
export function compareMarts(prices, shelves) {
  const marts = allMarts(prices);
  const compared = shelves
    .map(({ slug, group, rows }) => {
      const seen = new Map();
      for (const row of rows) {
        const brand = brandFor(prices, group, row.name);
        if (brand && !seen.has(brand)) seen.set(brand, { ...row, stores: inMarts(prices, brand) });
      }
      return { slug, rows: [...seen.values()] };
    })
    .filter(({ rows }) => rows.length > 1)
    .map((shelf) => ({ ...shelf, gap: Math.max(...shelf.rows.map((row) => row.stores)) - shelf.rows[0].stores }));
  return { marts, compared, different: compared.filter((shelf) => shelf.gap >= CLEARLY).toSorted((x, y) => y.gap - x.gap) };
}

/**
 * 마트에 흔한 상품이 AI 답에도 흔한지 본다. rows: { slug, id, name, group, answers, total }
 * 드물다: 마트 절반이 넘는 곳에서 조사됐는데, 답은 열 편에 한 편이 안 된다.
 */
export function compareCommon(prices, rows) {
  const marts = allMarts(prices);
  const goods = rows
    .map((row) => ({ ...row, brand: brandFor(prices, row.group, row.name) }))
    .filter((row) => row.brand)
    .map(({ brand, ...row }) => ({ ...row, stores: inMarts(prices, brand) }))
    .filter((row) => row.stores >= CLEARLY)
    .toSorted((x, y) => y.stores - x.stores || x.answers - y.answers);
  const half = goods.filter((row) => row.stores * 2 > marts);
  return { marts, goods, half, rare: half.filter((row) => row.answers * 10 < row.total) };
}
