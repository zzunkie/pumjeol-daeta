// 브라우저와 Node에서 함께 쓴다. 링크에는 정해진 식별자만 담고 자유 입력은 받지 않는다.
export const DECLINE = 'none';
const MAX_CHOICES = 4;

export function askQuery({ shelf, wanted, choices }) {
  const query = new URLSearchParams({ s: shelf, i: wanted });
  for (const id of choices) query.append('c', id);
  return `?${query}`;
}

export function replyQuery({ shelf, wanted, pick }) {
  return `?${new URLSearchParams({ s: shelf, i: wanted, p: pick })}`;
}

function base(params, index) {
  for (const key of params.keys()) if (!['s', 'i', 'c', 'p'].includes(key)) return null;
  for (const key of ['s', 'i', 'p']) if (params.getAll(key).length > 1) return null;
  const shelf = Object.hasOwn(index.shelves, params.get('s') ?? '') ? index.shelves[params.get('s')] : null;
  const wantedId = params.get('i') ?? '';
  if (!shelf || !Object.hasOwn(shelf.subs, wantedId)) return null;
  const nameOf = (id) => ({ id, name: shelf.names[id] });
  return { shelf: { slug: params.get('s'), label: shelf.label }, wanted: nameOf(wantedId), allowed: shelf.subs[wantedId], nameOf };
}

/** 받는 사람 화면. 모르는 값이 하나라도 있으면 null */
export function parseAsk(search, index) {
  const params = new URLSearchParams(search);
  const found = base(params, index);
  if (!found || params.has('p')) return null;
  const choices = params.getAll('c');
  if (choices.length > MAX_CHOICES || new Set(choices).size !== choices.length) return null;
  if (choices.some((id) => !found.allowed.includes(id))) return null;
  return { shelf: found.shelf, wanted: found.wanted, choices: choices.map(found.nameOf) };
}

/** 답을 받은 화면 */
export function parseReply(search, index) {
  const params = new URLSearchParams(search);
  const found = base(params, index);
  if (!found || params.has('c')) return null;
  const pick = params.get('p');
  if (pick === DECLINE) return { shelf: found.shelf, wanted: found.wanted, pick: null };
  if (!found.allowed.includes(pick)) return null;
  return { shelf: found.shelf, wanted: found.wanted, pick: found.nameOf(pick) };
}

export function askMessage({ wanted, choices }) {
  if (!choices.length) return `${wanted.name} 없대. 다른 거 살까, 그냥 갈까?`;
  return `${wanted.name} 없대. 매대에 있는 것: ${choices.map((choice) => choice.name).join(', ')}. 뭐 살까?`;
}

export function replyMessage({ wanted, pick }) {
  return pick ? `${wanted.name} 대신 이거 사 와: ${pick.name}` : `${wanted.name} 없으면 그냥 와.`;
}

/**
 * 저장해 둔 "우리 집 대타"를 이번 자료와 견준다.
 * 이름이 합쳐지거나 빠졌으면 저장할 때 적어 둔 이름을 그대로 보여 준다.
 */
export function readSaved(saved, index) {
  return saved.map((entry) => {
    const shelf = index.shelves[entry.shelf];
    const subs = shelf?.subs[entry.wanted.id];
    if (!subs?.length) return { ...entry, state: 'missing' };
    const first = subs[0];
    if (entry.week === index.week || entry.first === first || shelf.alone?.includes(entry.wanted.id)) return { ...entry, state: 'same' };
    return { ...entry, state: 'changed', nowFirst: { id: first, name: shelf.names[first] } };
  });
}
