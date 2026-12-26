// 키 없이 화면을 보려고 지어낸 자료로 sample/snapshot.json을 만든다. 배포용 빌드는 이 자료를 받지 않는다.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { collect } from '../src/collect.mjs';
import { createClient } from '../src/genrank.mjs';
import { buildSnapshot } from '../src/snapshot.mjs';
import { mockFetch } from '../mock/api.mjs';

const cacheDir = await mkdtemp(path.join(tmpdir(), 'daeta-sample-'));
try {
  const client = createClient({ key: 'grk_test', fetch: mockFetch(), sleep: async () => {}, perMinute: 1e9 });
  const { week, shelves } = await collect(client, { cacheDir });
  await mkdir('sample', { recursive: true });
  await writeFile('sample/snapshot.json', `${JSON.stringify(buildSnapshot({ week, shelves, kind: 'sample' }), null, 1)}\n`);
  console.log(`견본 매대 ${shelves.length}개, 가짜 호출 ${client.calls}회 → sample/snapshot.json`);
} finally {
  await rm(cacheDir, { recursive: true, force: true });
}
