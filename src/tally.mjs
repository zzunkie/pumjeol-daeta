import { isSafeName, sameNameKeys } from './names.mjs';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD가 실제 날짜이고 일요일(GenRank.com의 한 주가 시작하는 날)인지 */
export function isWeekStart(value) {
  if (typeof value !== 'string' || !ISO.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(value) && date.getUTCDay() === 0;
}

/** latest부터 거슬러 올라간 n주. 오래된 주가 앞에 온다. */
export function weeksBack(latest, n) {
  if (!isWeekStart(latest)) throw new Error(`측정 주가 일요일 날짜가 아님: ${latest}`);
  const base = Date.parse(`${latest}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(base - (n - 1 - i) * 7 * 86400000).toISOString().slice(0, 10));
}

/**
 * 질문 하나의 한 주 응답에서 세는 데 필요한 것만 남긴다.
 * 답 원문(response_text)과 인용 주소는 여기서 버리고 어디에도 저장하지 않는다.
 */
export function reduceWeek(body, { slug, week }) {
  if (body?.question?.slug !== slug) throw new Error(`다른 질문의 응답: ${body?.question?.slug} (요청 ${slug})`);
  if (body.week_start !== week) throw new Error(`다른 주의 응답: ${body.week_start} (요청 ${week}, ${slug})`);
  const names = {};
  const answers = [];
  for (const response of body.responses ?? []) {
    if (response.status !== 'ok') continue;
    if (response.week_start && response.week_start !== week) throw new Error(`응답 안에 다른 주가 섞임: ${slug}`);
    const ids = new Set();
    for (const entity of response.entities ?? []) {
      if (!entity?.id || !entity.slug || !isSafeName(entity.name)) continue;
      ids.add(entity.id);
      names[entity.id] = { name: entity.name.trim(), slug: entity.slug };
    }
    answers.push([...ids].sort());
  }
  return { slug, week, methodologyVersion: body.methodology_version ?? null, answers, names };
}

/** "매그넘"과 "마그넘", "열라면"과 "오뚜기 열라면"을 한 이름으로 합친다. 답이 많은 쪽의 id를 남긴다. */
export function mergeSameNames(weeks) {
  const answers = new Map();
  for (const id of weeks.flatMap((week) => week.answers.flat())) answers.set(id, (answers.get(id) ?? 0) + 1);
  const names = Object.assign({}, ...weeks.map((week) => week.names));
  const all = Object.keys(names);
  const keys = sameNameKeys(all.map((id) => names[id].name));
  const groups = Map.groupBy(all, (_, i) => keys[i]);
  const kept = new Map();
  for (const ids of groups.values()) {
    const [first] = ids.toSorted((x, y) => (answers.get(y) ?? 0) - (answers.get(x) ?? 0) || (x < y ? -1 : 1));
    for (const id of ids) kept.set(id, first);
  }
  return weeks.map((week) => {
    const merged = {};
    for (const [id, info] of Object.entries(week.names)) if (kept.get(id) === id || !merged[kept.get(id)]) merged[kept.get(id)] = info;
    return { ...week, names: merged, answers: week.answers.map((ids) => [...new Set(ids.map((id) => kept.get(id)))].sort()) };
  });
}

/** 여러 주의 답을 이어 이름마다, 쌍마다 답의 수를 센다. */
export function tallyShelf(weeks) {
  const nodes = new Map();
  const pairs = new Map();
  let total = 0;
  for (const week of weeks) {
    for (const [id, info] of Object.entries(week.names)) {
      // 표기가 바뀌었으면 가장 최근 주의 이름을 쓴다.
      nodes.set(id, { answers: nodes.get(id)?.answers ?? 0, ...info });
    }
    for (const ids of week.answers) {
      total += 1;
      ids.forEach((a, i) => {
        nodes.get(a).answers += 1;
        for (const b of ids.slice(i + 1)) pairs.set(`${a} ${b}`, (pairs.get(`${a} ${b}`) ?? 0) + 1);
      });
    }
  }
  const edges = [...pairs].map(([key, answers]) => {
    const [a, b] = key.split(' ');
    return { a, b, answers };
  });
  return { total, nodes, edges };
}
