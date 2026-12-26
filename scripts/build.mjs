// data/snapshot.json으로 dist/를 만든다. --sample이면 지어낸 자료로 sample/site/를 만든다.
import { readdir, readFile } from 'node:fs/promises';
import { renderSite, writeSite } from '../src/site.mjs';

const sample = process.argv.includes('--sample');
const input = sample ? 'sample/snapshot.json' : 'data/snapshot.json';
const snapshot = JSON.parse(await readFile(input, 'utf8'));
if (!sample && snapshot.kind !== 'measured') throw new Error('배포용 빌드에는 실제로 측정한 자료만 씁니다.');
const images = (await readdir('web/og').catch(() => [])).map((name) => name.replace(/\.png$/, ''));
const prices = sample ? null : JSON.parse(await readFile('data/prices.json', 'utf8'));
const files = renderSite(snapshot, { images, prices, base: process.env.BASE ?? '/', origin: process.env.ORIGIN });
const out = sample ? 'sample/site' : 'dist';
await writeSite(files, out);
console.log(`${out}: 파일 ${files.size}개, 측정 주 ${snapshot.window.to}`);
