const BASE = 'https://www.genrank.com/api/v2';

export class GenRankError extends Error {
  constructor(message, { status, code, path } = {}) {
    super(message);
    this.name = 'GenRankError';
    Object.assign(this, { status, code, path });
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * GenRank.com API v2 읽기. 키는 Authorization 헤더에만 넣고, 오류 문장과 기록에는 경로만 남긴다.
 * 분당 한도에 걸리면 Retry-After만큼 기다리고, 하루나 한 달 한도를 다 쓰면 바로 멈춘다.
 */
export function createClient({
  key,
  base = BASE,
  perMinute = 10,
  timeoutMs = 20000,
  retries = 3,
  fetch: request = globalThis.fetch,
  sleep = wait,
  now = Date.now,
} = {}) {
  if (!key) throw new GenRankError('GENRANK_API_KEY가 없습니다.', { code: 'NO_KEY' });
  const gap = Math.ceil(60000 / perMinute);
  let nextAt = 0;
  let calls = 0;
  let quotaLeft = null;

  async function get(path, query = {}) {
    const url = new URL(base + path);
    url.searchParams.set('language', 'ko');
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);

    for (let attempt = 0; ; attempt += 1) {
      const delay = nextAt - now();
      if (delay > 0) await sleep(delay);
      nextAt = now() + gap;
      calls += 1;

      let response;
      try {
        response = await request(url, {
          headers: { Authorization: `Bearer ${key}` },
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (cause) {
        if (attempt < retries) {
          await sleep(2000 * (attempt + 1));
          continue;
        }
        throw new GenRankError(`${path}: 연결하지 못했습니다 (${cause.name})`, { code: 'NETWORK', path });
      }

      const left = response.headers.get('x-quota-remaining');
      if (left !== null) quotaLeft = Number(left);

      if (response.ok) {
        return { body: await response.json(), stale: response.headers.get('x-genrank-stale') };
      }
      const code = (await response.json().catch(() => ({}))).code ?? 'UNKNOWN';
      const retryable = code === 'RATE_LIMITED' || response.status === 503;
      if (retryable && attempt < retries) {
        const seconds = Number(response.headers.get('retry-after')) || 30;
        await sleep(Math.min(seconds, 120) * 1000);
        continue;
      }
      throw new GenRankError(`${path}: ${response.status} ${code}`, { status: response.status, code, path });
    }
  }

  return {
    get,
    get calls() {
      return calls;
    },
    get quotaLeft() {
      return quotaLeft;
    },
  };
}

/** 한국 시간 일요일인지. 일요일은 주간 측정일이라 분당·하루 한도가 기본값으로 내려간다. */
export function isSundayInSeoul(date) {
  return new Date(date.valueOf() + 9 * 3600000).getUTCDay() === 0;
}

const RAISED_UNTIL = Date.parse('2027-01-20T00:00:00+09:00');

export function limitsOn(date, { raised }) {
  const active = raised && date.valueOf() < RAISED_UNTIL && !isSundayInSeoul(date);
  return active ? { perMinute: 30, perDay: 1000 } : { perMinute: 10, perDay: 100 };
}
