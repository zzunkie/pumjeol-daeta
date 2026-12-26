// API 문서(2.13.1)에 적힌 응답 모양을 그대로 흉내 내는 가짜 서버. 이름과 숫자는 모두 지어냈다.
import { weeksBack } from '../src/tally.mjs';

export const SAMPLE_WEEK = '2026-12-20';

const SHELVES = [
  ['products-home-cleaning', 'softener-long-scent', '향 오래가는 섬유유연제 추천해 줘', [['마바향', '가나린', '사아결', '자차온 코튼'], ['다라솜', '카타온', '파하늘', '마바향'], ['아람빛', '누리솜', '가나린']]],
  ['products-home-cleaning', 'dish-soap-gentle', '손에 순한 주방세제 추천해 줘', [['뽀글손', '맑은콩', '보들레'], ['초록접시', '맑은콩', '쌀뜨물방울'], ['보들레', '초록접시']]],
  ['products-home-cleaning', 'cleaning-best-general', '가성비 좋은 세제와 청소용품은?', [['마바향', '뽀글손']]],
  ['products-home-paper', 'kitchen-towel-strong', '잘 안 찢어지는 키친타월 추천해 줘', [['도톰결', '구름겹', '세겹이'], ['구름겹', '한장더', '도톰결']]],
  ['products-food-instant', 'food-instant-best-spicy-ramen', '매운 라면 추천해 줘', [['불가마면', '홍고추탕면', '얼큰대장'], ['왕뚝배기면', '얼큰대장', '가벼운면'], ['홍고추탕면', '왕뚝배기면']]],
  ['products-food-instant', 'food-instant-best-diet-meal', '밤에 먹기 좋은 저칼로리 라면 추천해 줘', [['가벼운면', '곤약한컵', '두부국수컵'], ['가벼운면', '두부국수컵', '메밀한컵'], ['곤약한컵', '반그릇면']]],
  ['products-food-snacks', 'snack-with-beer', '맥주랑 먹기 좋은 과자 추천해 줘', [['바삭고래', '감자돌이', '콘바람'], ['먹태조각', '감자돌이', '김부스럭'], ['콘바람', '먹태조각']]],
  ['products-food-snacks', 'snack-baby', '아기 과자 추천해 줘', [['쌀별과자', '떡과자']]],
  ['products-food-coffee', 'coffee-stick-less-sweet', '덜 단 믹스커피 추천해 줘', [['새벽커피', '골목다방', '한숟갈'], ['골목다방', '볶은아침', '새벽커피']]],
  ['products-food-softdrinks', 'sparkling-zero', '제로 탄산음료 추천해 줘', [['톡소다', '레몬콕', '빈칼로리콜라'], ['빈칼로리콜라', '자몽팡', '톡소다']]],
  ['products-food-condiments', 'soy-sauce-soup', '국 끓일 때 좋은 간장 추천해 줘', [['장독대', '맑은국간장', '콩마당'], ['콩마당', '씨간장집', '장독대']]],
  ['products-food-frozen', 'ice-cream-fruit', '과일 맛 아이스크림 추천해 줘', [['수박얼음', '귤알갱이', '포도콕'], ['포도콕', '망고한입', '수박얼음']]],
];

function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (text) => [...text].reduce((sum, char) => (Math.imul(sum, 31) + char.codePointAt(0)) >>> 0, 7);
export const idOf = (name) => `${hash(name).toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`;
const entity = (name, rank) => ({ id: idOf(name), slug: name.replace(/\s+/g, '-'), name, rank, role: 'answer' });

const MODELS = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'];

export function sampleAnswers(slug, week) {
  const shelf = SHELVES.find((row) => row[1] === slug);
  const groups = shelf[3];
  const all = [...new Set(groups.flat())];
  return MODELS.map((model) => {
    const next = random(hash(slug + week + model));
    const names = groups[Math.floor(next() * groups.length)].filter(() => next() < 0.85);
    const extra = all[Math.floor(next() * all.length)];
    return { model, names: [...new Set(next() < 0.35 ? [...names, extra] : names)] };
  });
}

function questionResults(slug, week) {
  const [category, , text] = SHELVES.find((row) => row[1] === slug);
  return {
    meta: { methodology_version: '7.2' },
    question: { id: `q-${slug}`, slug, text, status: 'active', replaced_by: null, region_id: null, intent: 'best', topic: null, categories: [category] },
    week_start: week,
    methodology_version: '7.2',
    models: [],
    responses: sampleAnswers(slug, week).map(({ model, names }) => ({
      model_id: model,
      measured_at: `${week}T03:00:00Z`,
      week_start: week,
      route: 'direct',
      search_location: null,
      response_text: `지어낸 답 원문: ${names.join(', ')}`,
      entities: names.map((name, i) => entity(name, i + 1)),
      citations: [{ url: 'https://example.com/a', domain: 'example.com', title: '지어낸 글', type: 'media' }],
      status: 'ok',
    })),
    cells_4w: { from_week: week, to_week: week, cells: [] },
    entities: [],
  };
}

const json = (body, { status = 200, headers = {} } = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-quota-remaining': '900', ...headers } });

/** fetch 대신 넣는 함수. override가 응답을 돌려주면 그 응답을 쓴다. */
export function mockFetch({ week = SAMPLE_WEEK, key = 'grk_test', override = () => null } = {}) {
  const requests = [];
  const run = async (url, init) => {
    const { pathname, searchParams } = new URL(url);
    const path = pathname.replace('/api/v2', '');
    requests.push({ path, query: Object.fromEntries(searchParams), headers: init.headers });
    const custom = override({ path, searchParams, n: requests.length });
    if (custom) return custom;
    if (init.headers.Authorization !== `Bearer ${key}`) return json({ error: 'unknown key', code: 'UNAUTHORIZED' }, { status: 401 });
    if (searchParams.get('language') !== 'ko') return json({ error: 'language', code: 'VALIDATION_ERROR' }, { status: 400 });
    if (path === '/runs') {
      const [before, last] = weeksBack(week, 2);
      return json({ meta: {}, runs: [last, before].map((each) => ({ id: each, week_start: each, scope: 'national', language: 'ko', status: 'completed' })) });
    }
    const category = path.match(/^\/categories\/([^/]+)\/questions$/)?.[1];
    if (category) {
      const questions = SHELVES.filter((row) => row[0] === category).map(([, slug, text]) => ({ id: `q-${slug}`, slug, text, status: 'active', region_id: null, weeks_measured: 20 }));
      return json({ meta: {}, category: { key: category }, questions, total: questions.length });
    }
    const slug = path.match(/^\/questions\/([^/]+)\/results$/)?.[1];
    if (slug && SHELVES.some((row) => row[1] === slug)) return json(questionResults(slug, searchParams.get('week')));
    return json({ error: 'no such path', code: 'NOT_FOUND' }, { status: 404 });
  };
  run.requests = requests;
  return run;
}

export { json as mockJson };
