// 새 측정 주가 끝났으면 data/snapshot.json을 한꺼번에 바꾼다. 중간에 실패하면 지난 자료를 그대로 둔다.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { collect } from '../src/collect.mjs';
import { createClient, limitsOn } from '../src/genrank.mjs';
import { buildSnapshot } from '../src/snapshot.mjs';

const OUT = 'data/snapshot.json';
const current = await readFile(OUT, 'utf8').then(JSON.parse, () => null);
const limits = limitsOn(new Date(), { raised: process.env.GENRANK_RAISED_LIMIT === '1' });

try {
  const client = createClient({ key: process.env.GENRANK_API_KEY, perMinute: limits.perMinute });
  const result = await collect(client, {
    cacheDir: '.cache',
    have: process.argv.includes('--force') ? null : current?.window.to,
    dailyLimit: limits.perDay - 5,
    log: console.log,
  });
  if (result.unchanged) {
    console.log(`${result.week} 주 자료가 이미 있습니다.`);
  } else {
    const snapshot = buildSnapshot(result);
    await mkdir('data', { recursive: true });
    await writeFile(`${OUT}.tmp`, `${JSON.stringify(snapshot)}\n`);
    await rename(`${OUT}.tmp`, OUT);
    console.log(`${result.week} 주로 바꿨습니다. 매대 ${snapshot.shelves.length}개, 호출 ${client.calls}회.`);
  }
} catch (error) {
  console.error(`자료를 바꾸지 않았습니다. ${error.message}`);
  process.exitCode = 1;
}
