import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { collect } from '../src/collect.mjs';
import { createClient } from '../src/genrank.mjs';
import { mockFetch } from './api.mjs';

/** 가짜 API에서 받은 매대 자료 */
export async function sampleShelves() {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'daeta-test-'));
  try {
    return await collect(createClient({ key: 'grk_test', fetch: mockFetch(), sleep: async () => {}, perMinute: 1e9 }), { cacheDir });
  } finally {
    await rm(cacheDir, { recursive: true, force: true });
  }
}
