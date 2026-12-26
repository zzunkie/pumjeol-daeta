// 한국소비자원 「생필품 가격 정보」 CSV에서 우리 매대에 있는 품목의 값만 골라 data/prices.json을 만든다.
// 파일은 https://www.data.go.kr/data/15083256/fileData.do 에서 로그인 없이 받는다. 달마다 새 파일이 올라온다.
// 쓰는 법: node scripts/prices.mjs 받은파일.csv
import { readFile, writeFile } from 'node:fs/promises';
import { buildPrices, readRows } from '../src/prices.mjs';

const [file] = process.argv.slice(2);
if (!file) throw new Error('받은 CSV 파일의 경로를 적어 주세요.');
const priced = JSON.parse(await readFile('config/priced.json', 'utf8'));
const prices = buildPrices(readRows(new TextDecoder('euc-kr').decode(await readFile(file))), priced);
await writeFile('data/prices.json', `${JSON.stringify(prices, null, 1)}\n`);
console.log(`data/prices.json: ${prices.date} 조사, 매장 ${prices.places.reduce((sum, place) => sum + place.stores, 0)}곳, 상표 ${prices.brands.length}개`);
