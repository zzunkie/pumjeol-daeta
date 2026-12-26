import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient, isSundayInSeoul, limitsOn } from '../src/genrank.mjs';
import { mockJson } from '../mock/api.mjs';

const KEY = 'grk_not-a-key';
function clientWith(responses, options = {}) {
  const slept = [];
  let clock = 0;
  const seen = [];
  const client = createClient({
    key: KEY,
    now: () => clock,
    sleep: async (ms) => { slept.push(ms); clock += ms; },
    fetch: async (url, init) => { seen.push({ url: String(url), init }); const next = responses.shift(); if (next instanceof Error) throw next; return next; },
    ...options,
  });
  return { client, slept, seen };
}
const refused = (status, code, headers) => mockJson({ error: `${KEY} 거절`, code }, { status, headers });

test('키는 헤더에만 넣고 주소에는 넣지 않는다', async () => {
  const { client, seen } = clientWith([mockJson({ ok: 1 })]);
  await client.get('/runs');
  assert.equal(seen[0].init.headers.Authorization, `Bearer ${KEY}`);
  assert.doesNotMatch(seen[0].url, /grk_/);
  assert.match(seen[0].url, /language=ko/);
});
test('키가 없으면 부르기 전에 멈춘다', () => assert.throws(() => createClient({ key: '' }), { code: 'NO_KEY' }));
test('401은 다시 부르지 않고, 오류 문장에 키가 없다', async () => {
  const { client, seen } = clientWith([refused(401, 'UNAUTHORIZED')]);
  await assert.rejects(client.get('/runs'), (error) => error.code === 'UNAUTHORIZED' && !JSON.stringify([error.message, error.stack, { ...error }]).includes(KEY));
  assert.equal(seen.length, 1);
});
test('분당 한도에 걸리면 Retry-After만큼 기다린 뒤 다시 부른다', async () => {
  const { client, slept } = clientWith([refused(429, 'RATE_LIMITED', { 'retry-after': '23' }), mockJson({ ok: 1 })]);
  assert.deepEqual((await client.get('/runs')).body, { ok: 1 });
  assert.equal(slept[0], 23000);
});
test('하루 한도를 다 쓰면 기다리지 않고 멈춘다', async () => {
  const { client, slept, seen } = clientWith([refused(429, 'QUOTA_EXCEEDED', { 'retry-after': '40000' })]);
  await assert.rejects(client.get('/runs'), { code: 'QUOTA_EXCEEDED' });
  assert.deepEqual([slept.length, seen.length], [0, 1]);
});
test('503은 정해 둔 횟수까지만 다시 부른다', async () => {
  const { client, seen } = clientWith(Array.from({ length: 9 }, () => refused(503, 'UNAVAILABLE', { 'retry-after': '1' })));
  await assert.rejects(client.get('/runs'), { code: 'UNAVAILABLE' });
  assert.equal(seen.length, 4);
});
test('연결이 끊기면 다시 부르고, 끝내 안 되면 경로만 적힌 오류를 낸다', async () => {
  const { client } = clientWith(Array.from({ length: 4 }, () => new TypeError(`fetch failed ${KEY}`)));
  await assert.rejects(client.get('/runs'), (error) => error.code === 'NETWORK' && !error.message.includes(KEY));
});
test('분당 10회면 호출 사이를 6초 이상 벌린다', async () => {
  const { client, slept } = clientWith([mockJson({}), mockJson({})], { perMinute: 10 });
  await client.get('/a');
  await client.get('/b');
  assert.deepEqual(slept, [6000]);
});
test('남은 하루 한도를 헤더에서 읽는다', async () => {
  const { client } = clientWith([mockJson({}, { headers: { 'x-quota-remaining': '58' } })]);
  await client.get('/runs');
  assert.equal(client.quotaLeft, 58);
});
test('지난 응답을 받으면 표시를 함께 돌려준다', async () => {
  const { client } = clientWith([mockJson({}, { headers: { 'x-genrank-stale': '2026-12-20T00:00:00Z' } })]);
  assert.equal((await client.get('/runs')).stale, '2026-12-20T00:00:00Z');
});
test('일요일은 한국 시간으로 가린다', () => {
  assert.equal(isSundayInSeoul(new Date('2027-01-09T15:00:00Z')), true);
  assert.equal(isSundayInSeoul(new Date('2027-01-10T15:00:00Z')), false);
});
for (const [at, raised, perDay] of [
  ['2027-01-09T12:00:00+09:00', true, 1000],
  ['2027-01-10T12:00:00+09:00', true, 100],
  ['2027-01-19T23:59:00+09:00', true, 1000],
  ['2027-01-20T00:00:00+09:00', true, 100],
  ['2027-01-09T12:00:00+09:00', false, 100],
]) {
  test(`하루 한도: ${at.slice(0, 16)}${raised ? '' : ' (기본 키)'} → ${perDay}`, () => assert.equal(limitsOn(new Date(at), { raised }).perDay, perDay));
}
