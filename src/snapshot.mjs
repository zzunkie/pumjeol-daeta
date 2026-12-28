import { MAX_ITEMS, MAX_SUBS, METHOD, MIN_TOGETHER, NAME_MAX, SHOWN, WINDOW_WEEKS } from './config.mjs';
import { commonOn, goodOf, isSafeName, mentions, notOnShelf, sameKind, sameLine, shownName, soldOnlyAt } from './names.mjs';
import { firstPickDiversity, pickSubstitutes } from './pick.mjs';
import { isWeekStart, mergeSameNames, tallyShelf } from './tally.mjs';

const byAnswers = (tally) => (x, y) =>
  tally.nodes.get(y).answers - tally.nodes.get(x).answers || (x < y ? -1 : 1);

/** 매대에 놓을 수 있는 이름을 답이 많은 순으로 */
export function shelfNames(tally) {
  return [...tally.nodes.keys()]
    .filter((id) => tally.nodes.get(id).answers >= MIN_TOGETHER && !notOnShelf(tally.nodes.get(id).name))
    .sort(byAnswers(tally));
}

export function pickFor(id, tally, slug, method = METHOD) {
  const wanted = tally.nodes.get(id)?.name;
  return pickSubstitutes(id, tally, { method, sameLine, allow: (_, node) => !notOnShelf(node.name) && sameKind(slug, wanted, node.name) });
}

/** 대타가 둘이 안 되면 같은 매대에서 답에 많이 나온 이름으로 채운다. */
function oftenFor(id, subs, ids, tally, slug) {
  const nameOf = (each) => tally.nodes.get(each).name;
  const taken = [id, ...subs.map((sub) => sub.id)];
  const often = [];
  for (const each of ids) {
    if (taken.length > SHOWN) break;
    if (taken.some((other) => other === each || sameLine(nameOf(other), nameOf(each))) || !sameKind(slug, nameOf(id), nameOf(each))) continue;
    taken.push(each);
    often.push(each);
  }
  return often;
}

/** 마트에 흔한 상품마다 그 이름이 나온 답을 센다. 한 답에 맛이 다른 이름이 여럿 나와도 한 편이다. */
const countCommon = (slug, weeks) =>
  commonOn(slug).map((good) => ({
    id: good.id,
    answers: weeks.reduce((sum, week) => sum + week.answers.filter((ids) => ids.some((id) => mentions(good, week.names[id].name))).length, 0),
  }));

function buildShelf(shelf) {
  const weeks = mergeSameNames(shelf.weeks);
  const now = tallyShelf(weeks.slice(-WINDOW_WEEKS));
  const before = tallyShelf(weeks.slice(0, WINDOW_WEEKS));
  const names = {};
  const keep = (id) => {
    const { name, slug } = now.nodes.get(id);
    names[id] = { name: shownName(name), slug, ...(soldOnlyAt(name) ? { soldAt: soldOnlyAt(name) } : {}) };
  };
  const ids = shelfNames(now).slice(0, MAX_ITEMS);
  const items = ids.map((id) => {
    const subs = pickFor(id, now, shelf.slug);
    const often = oftenFor(id, subs, ids, now, shelf.slug);
    const previous = before.nodes.has(id) ? pickFor(id, before, shelf.slug)[0]?.id : undefined;
    keep(id);
    subs.forEach((sub) => keep(sub.id));
    const item = { id, answers: now.nodes.get(id).answers, subs, ...(often.length ? { often } : {}) };
    const changed = previous && subs[0] && previous !== subs[0].id && now.nodes.has(previous);
    if (changed) {
      item.previousFirst = previous;
      keep(previous);
    }
    return item;
  }).filter((item) => item.subs.length || item.often); // 과자 매대의 젤리처럼 같은 종류가 하나도 없으면 이 매대 물건으로 보지 않는다.
  const { slug, text, label, category } = shelf;
  const common = countCommon(slug, weeks.slice(-WINDOW_WEEKS));
  return { slug, text, label, category, answers: now.total, items, names, ...(common.length ? { common } : {}) };
}

/** 이 자료를 세어야만 나오는 사실 세 가지 */
export function countFindings(shelves) {
  const top = { decided: 0, undecided: 0, notRunnerUp: [] };
  for (const shelf of shelves) {
    const [first] = shelf.items;
    const nameOf = (item) => shelf.names[item.id].name;
    // 종류가 다르거나 이름이 겹쳐 대타가 될 수 없는 이름은 건너뛴다.
    const second = shelf.items.slice(1).find((item) => sameKind(shelf.slug, nameOf(first), nameOf(item)) && !sameLine(nameOf(first), nameOf(item)));
    if (!first?.subs[0] || !second) {
      top.undecided += 1;
      continue;
    }
    top.decided += 1;
    if (first.subs[0].id !== second.id) {
      top.notRunnerUp.push({ shelf: shelf.slug, wanted: first.id, sub: first.subs[0].id, runnerUp: second.id });
    }
  }

  // 화장지와 즉석밥처럼 다른 물건을 파는 매대끼리는 견주지 않는다.
  const places = new Map();
  for (const shelf of shelves) {
    for (const item of shelf.items) {
      const key = `${item.id} ${goodOf(shelf.slug)}`;
      if (item.subs[0]) places.set(key, [...(places.get(key) ?? []), { shelf: shelf.slug, sub: item.subs[0].id }]);
    }
  }
  const several = [...places].filter(([, list]) => list.length > 1);
  const reasons = {
    several: several.length,
    different: several
      .filter(([, list]) => new Set(list.map((place) => place.sub)).size > 1)
      .map(([key, list]) => ({ wanted: key.split(' ')[0], places: list })),
  };

  const alone = shelves.flatMap((shelf) =>
    shelf.items.filter((item) => item.subs.length === 0).map((item) => ({ shelf: shelf.slug, wanted: item.id, answers: item.answers })),
  );
  const items = shelves.reduce((sum, shelf) => sum + shelf.items.length, 0);
  return { top, reasons, alone, items };
}

export function buildSnapshot({ week, shelves, kind = 'measured' }) {
  for (const shelf of shelves) {
    if (shelf.weeks.length !== WINDOW_WEEKS + 1) throw new Error(`${shelf.slug}: ${shelf.weeks.length}주만 있음`);
    if (shelf.weeks.at(-1).week !== week) throw new Error(`${shelf.slug}: 마지막 주가 ${shelf.weeks.at(-1).week}`);
  }
  const versions = new Set(shelves.map((shelf) => shelf.weeks.at(-1).methodologyVersion));
  if (versions.size !== 1) throw new Error(`방법론 버전이 섞임: ${[...versions].join(', ')}`);
  const built = shelves.map(buildShelf).filter((shelf) => shelf.items.some((item) => item.subs.length));
  const snapshot = {
    kind,
    method: METHOD,
    window: { from: shelves[0].weeks.at(-WINDOW_WEEKS).week, to: week, weeks: WINDOW_WEEKS },
    methodologyVersion: [...versions][0],
    shelves: built,
    findings: countFindings(built),
  };
  const errors = validateSnapshot(snapshot);
  if (errors.length) throw new Error(`자료 검사 실패:\n${errors.join('\n')}`);
  return snapshot;
}

const KEYS = {
  snapshot: ['kind', 'method', 'window', 'methodologyVersion', 'shelves', 'findings'],
  shelf: ['slug', 'text', 'label', 'category', 'answers', 'items', 'names', 'common'],
  category: ['key', 'name', 'pack'],
  item: ['id', 'answers', 'subs', 'often', 'previousFirst'],
  sub: ['id', 'together', 'own'],
  name: ['name', 'slug', 'soldAt'],
  common: ['id', 'answers'],
};

/**
 * 공개해도 되는 모양인지 본다. 정해 둔 칸 밖의 값(점수, 순위, 답 원문, 인용 주소)이 딸려 오면 막는다.
 */
export function validateSnapshot(snapshot) {
  const errors = [];
  const only = (where, object, allowed) => {
    for (const key of Object.keys(object ?? {})) if (!allowed.includes(key)) errors.push(`${where}: 공개하지 않는 칸 ${key}`);
  };
  only('자료', snapshot, KEYS.snapshot);
  if (!['measured', 'sample'].includes(snapshot.kind)) errors.push(`자료 종류를 알 수 없음: ${snapshot.kind}`);
  const { from, to } = snapshot.window ?? {};
  if (!isWeekStart(from) || !isWeekStart(to)) errors.push('측정 기간이 일요일 날짜가 아님');
  else if ((Date.parse(to) - Date.parse(from)) / 604800000 + 1 !== WINDOW_WEEKS) errors.push('측정 기간이 정해 둔 주 수와 다름');
  if (!snapshot.shelves?.length) errors.push('매대가 하나도 없음');

  for (const shelf of snapshot.shelves ?? []) {
    const at = shelf.slug;
    only(at, shelf, KEYS.shelf);
    only(`${at} 분야`, shelf.category, KEYS.category);
    if (shelf.items.length > MAX_ITEMS) errors.push(`${at}: 이름이 ${MAX_ITEMS}개보다 많음`);
    for (const [id, name] of Object.entries(shelf.names)) {
      only(`${at} 이름 ${id}`, name, KEYS.name);
      if (!isSafeName(name.name)) errors.push(`${at}: 쓸 수 없는 이름 (${NAME_MAX}자 이하, 주소와 기호 없음)`);
    }
    for (const good of shelf.common ?? []) {
      only(`${at} 흔한 상품`, good, KEYS.common);
      if (!commonOn(at).some(({ id }) => id === good.id)) errors.push(`${at}: 목록에 없는 흔한 상품 ${good.id}`);
      if (!(good.answers >= 0 && good.answers <= shelf.answers)) errors.push(`${at}: 답의 수가 맞지 않음 ${good.id}`);
    }
    for (const item of shelf.items) {
      only(`${at} 항목`, item, KEYS.item);
      if (!shelf.names[item.id]) errors.push(`${at}: 이름 없는 항목 ${item.id}`);
      if (item.subs.length > MAX_SUBS) errors.push(`${at}: 대타가 ${MAX_SUBS}개보다 많음`);
      const often = item.often ?? [];
      const ids = [...item.subs.map((sub) => sub.id), ...often];
      if (often.length && ids.length > SHOWN) errors.push(`${at}: 채운 이름이 많음 ${item.id}`);
      for (const id of often) if (!shelf.items.some((each) => each.id === id)) errors.push(`${at}: 매대에 없는 이름으로 채움 ${id}`);
      if (new Set(ids).size !== ids.length || ids.includes(item.id)) errors.push(`${at}: 대타가 겹침 ${item.id}`);
      for (const sub of item.subs) {
        only(`${at} 대타`, sub, KEYS.sub);
        if (!shelf.names[sub.id]) errors.push(`${at}: 이름 없는 대타 ${sub.id}`);
        if (sub.together < MIN_TOGETHER || sub.together > item.answers || sub.together > sub.own) {
          errors.push(`${at}: 답의 수가 맞지 않음 ${item.id} ${sub.id}`);
        }
      }
    }
  }
  return errors;
}

/** 정렬 방법마다 첫 대타의 다양성을 잰다. 방법을 고를 때 쓴다. */
export function diversityByMethod(shelf, methods) {
  const tally = tallyShelf(mergeSameNames(shelf.weeks).slice(-WINDOW_WEEKS));
  const ids = shelfNames(tally).slice(0, MAX_ITEMS);
  return Object.fromEntries(
    methods.map((method) => [method, firstPickDiversity(ids.map((id) => pickFor(id, tally, shelf.slug, method)[0]?.id))]),
  );
}
