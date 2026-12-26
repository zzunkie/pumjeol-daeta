import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { collect, latestCompleted, WEEKS_NEEDED } from '../src/collect.mjs';
import { MAX_SHELVES } from '../src/config.mjs';
import { createClient } from '../src/genrank.mjs';
import { fields } from '../src/shelves.mjs';
import { mockFetch, mockJson, SAMPLE_WEEK } from '../mock/api.mjs';

const dirs = [];
async function setUp(options) {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'daeta-test-'));
  dirs.push(cacheDir);
  const fetch = mockFetch(options);
  const make = () => createClient({ key: 'grk_test', fetch, sleep: async () => {}, perMinute: 1e9 });
  return { cacheDir, fetch, make };
}
after(() => Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true }))));
const run = (week, status = 'completed', scope = 'national') => ({ week_start: week, status, scope });

test('끝나지 않은 측정과 지역 측정은 최신 주로 보지 않는다', () => {
  assert.equal(latestCompleted([run('2026-12-27', 'running'), run('2026-12-27', 'completed', 'regional'), run('2026-12-13'), run('2026-12-20')]), '2026-12-20');
  assert.equal(latestCompleted([run('2026-12-27', 'running')]), null);
});
test('이미 가진 주면 상태만 보고 끝낸다', async () => {
  const { cacheDir, fetch, make } = await setUp();
  assert.deepEqual(await collect(make(), { cacheDir, have: SAMPLE_WEEK }), { week: SAMPLE_WEEK, unchanged: true });
  assert.equal(fetch.requests.length, 1);
});
test('모든 매대가 같은 아홉 주를 가진다', async () => {
  const { cacheDir, make } = await setUp();
  const { shelves } = await collect(make(), { cacheDir });
  assert.equal(new Set(shelves.map((shelf) => shelf.weeks.map((week) => week.week).join())).size, 1);
  assert.equal(shelves[0].weeks.length, 9);
});
test('확정된 주는 한 번만 읽는다', async () => {
  const { cacheDir, fetch, make } = await setUp();
  await collect(make(), { cacheDir });
  const first = fetch.requests.length;
  await collect(make(), { cacheDir });
  assert.equal(fetch.requests.length, first + 1);
});
test('저장해 둔 파일에는 답 원문과 인용 주소가 없다', async () => {
  const { cacheDir, make } = await setUp();
  await collect(make(), { cacheDir });
  for (const file of (await readdir(cacheDir, { recursive: true })).filter((name) => name.endsWith('.json'))) {
    assert.doesNotMatch(await readFile(path.join(cacheDir, file), 'utf8'), /지어낸 답 원문|example\.com|response_text/);
  }
});
test('중간에 한도가 끝나면 전체가 실패하고, 다음에 이어서 읽는다', async () => {
  let blocked = true;
  const { cacheDir, fetch, make } = await setUp({ override: ({ n }) => (blocked && n > 40 ? mockJson({ code: 'QUOTA_EXCEEDED' }, { status: 429 }) : null) });
  await assert.rejects(collect(make(), { cacheDir }), { code: 'QUOTA_EXCEEDED' });
  blocked = false;
  const before = fetch.requests.length;
  await collect(make(), { cacheDir });
  assert.ok(fetch.requests.length - before < 80);
});
test('정해 둔 하루 호출 수에 닿으면 스스로 멈춘다', async () => {
  const { cacheDir, fetch, make } = await setUp();
  await assert.rejects(collect(make(), { cacheDir, dailyLimit: 30 }), { code: 'DAILY_LIMIT' });
  assert.equal(fetch.requests.length, 30);
});
test('재지 않은 주가 있는 매대만 빼고 계속한다', async () => {
  const { cacheDir, make } = await setUp({
    override: ({ path: at, searchParams }) => (at.includes('food-instant-best-spicy-ramen') && searchParams.get('week') === '2026-11-08' ? mockJson({ code: 'WEEK_NOT_MEASURED' }, { status: 404 }) : null),
  });
  const { shelves } = await collect(make(), { cacheDir });
  assert.equal(shelves.length, 9);
  assert.ok(!shelves.some((shelf) => shelf.slug === 'food-instant-best-spicy-ramen'));
});
test('측정 상태가 지난 응답이면 자료를 바꾸지 않는다', async () => {
  const { cacheDir, make } = await setUp({ override: ({ path: at }) => (at === '/runs' ? mockJson({ runs: [run('2026-12-20')] }, { headers: { 'x-genrank-stale': 'x' } }) : null) });
  await assert.rejects(collect(make(), { cacheDir }), { code: 'STALE_RUNS' });
});
test('매주 갱신은 기본 키의 하루 100회 안에 들어간다', () => {
  assert.ok(1 + fields.categories.length + MAX_SHELVES <= 95);
});
test('첫 수집은 공모전 키의 하루 1,000회 안에 들어간다', () => {
  assert.ok(1 + fields.categories.length + MAX_SHELVES * WEEKS_NEEDED <= 995);
});
