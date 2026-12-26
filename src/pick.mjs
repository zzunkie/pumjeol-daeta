import { MAX_SUBS, METHOD, MIN_TOGETHER, SMOOTHING } from './config.mjs';

/** 0 이상의 정수만 횟수로 본다. */
export function count(value) {
  return Number.isInteger(value) && value >= 0 ? value : null;
}

/** wanted와 같은 답에 나온 이름들. 같은 쌍이 두 번 오면 더하지 않고 큰 값을 쓴다. */
export function neighborsOf(wanted, edges) {
  const found = new Map();
  for (const edge of edges) {
    if (!edge || edge.a === edge.b) continue;
    const other = edge.a === wanted ? edge.b : edge.b === wanted ? edge.a : null;
    const together = count(edge.answers);
    if (!other || together === null) continue;
    if (together > (found.get(other) ?? -1)) found.set(other, together);
  }
  return [...found].map(([id, together]) => ({ id, together }));
}

/**
 * 순서를 정하는 세 가지 방법.
 * raw: 함께 나온 답의 수. 어디에나 나오는 이름이 거의 모든 이름의 첫 대타가 된다.
 * lift: 우연히 함께 나올 횟수에 견준 비. 드물게 나온 이름이 크게 튄다.
 * closeness: 그 이름이 나온 답 가운데 찾던 이름도 나온 비율. 편수가 적으면 낮춰 센다.
 */
export const METHODS = {
  raw: ({ together }) => together,
  lift: ({ together, own, wantedOwn, total }) => (together * total) / (own * wantedOwn),
  closeness: ({ together, own }) => together / (own + SMOOTHING),
};

/**
 * @param {string} wanted 찾던 이름의 id
 * @param {{total:number, nodes:Map<string,{answers:number,name:string}>, edges:{a:string,b:string,answers:number}[]}} tally
 */
export function pickSubstitutes(wanted, tally, options = {}) {
  const { method = METHOD, min = MIN_TOGETHER, max = MAX_SUBS, allow = () => true, sameLine = () => false } = options;
  const order = METHODS[method];
  if (!order) throw new Error(`모르는 정렬 방법: ${method}`);
  const self = tally.nodes.get(wanted);
  if (!self || !count(self.answers)) return [];

  const ranked = neighborsOf(wanted, tally.edges)
    .filter(({ id, together }) => {
      const node = tally.nodes.get(id);
      if (!node || together < min) return false;
      // 함께 나온 답이 각자 나온 답보다 많을 수는 없다.
      if (together > node.answers || together > self.answers) return false;
      return allow(id, node) && !sameLine(self.name, node.name);
    })
    .map(({ id, together }) => {
      const node = tally.nodes.get(id);
      const value = order({ together, own: node.answers, wantedOwn: self.answers, total: tally.total });
      return { id, together, own: node.answers, name: node.name, value };
    })
    .sort((x, y) => y.value - x.value || y.together - x.together || y.own - x.own || (x.id < y.id ? -1 : 1));

  const picked = [];
  for (const row of ranked) {
    if (picked.length === max) break;
    if (picked.some((p) => sameLine(p.name, row.name))) continue;
    picked.push(row);
  }
  return picked.map(({ id, together, own }) => ({ id, together, own }));
}

/** 첫 대타가 얼마나 다양한지: 서로 다른 첫 대타 수 ÷ 대타가 있는 이름 수 */
export function firstPickDiversity(firstPicks) {
  const known = firstPicks.filter(Boolean);
  return known.length ? new Set(known).size / known.length : null;
}
