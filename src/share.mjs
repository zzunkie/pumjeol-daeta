// 브라우저와 Node에서 함께 쓴다. 물어보기와 답장 링크에는 정해진 식별자만 담는다.
// 명단 링크에만 자료에 없는 물건 이름을 짧은 글자로 담을 수 있다.
export const DECLINE = 'none';
const MAX_CHOICES = 6;
export const MAX_LINES = 20;
export const MAX_WORDS = 20;

/** 메신저가 링크 끝에 붙이는 꼬리표는 못 본 척한다. */
const TRACKERS = /^(utm_\w+|fbclid|gclid|igsh|igshid)$/;
function read(search) {
  const params = new URLSearchParams(search);
  for (const key of [...params.keys()]) if (TRACKERS.test(key)) params.delete(key);
  return params;
}

export function askQuery({ shelf, wanted, choices, place }) {
  const query = new URLSearchParams({ s: shelf, i: wanted });
  for (const id of choices) query.append('c', id);
  if (place) query.append('m', place);
  return `?${query}`;
}

export function replyQuery({ shelf, wanted, pick }) {
  return `?${new URLSearchParams({ s: shelf, i: wanted, p: pick })}`;
}

function base(params, index) {
  for (const key of params.keys()) if (!['s', 'i', 'c', 'p', 'm'].includes(key)) return null;
  for (const key of ['s', 'i', 'p', 'm']) if (params.getAll(key).length > 1) return null;
  const shelf = Object.hasOwn(index.shelves, params.get('s') ?? '') ? index.shelves[params.get('s')] : null;
  const wantedId = params.get('i') ?? '';
  if (!shelf || !Object.hasOwn(shelf.subs, wantedId)) return null;
  const nameOf = (id) => ({ id, name: shelf.names[id] });
  return { shelf: { slug: params.get('s'), label: shelf.label }, wanted: nameOf(wantedId), allowed: shelf.subs[wantedId], nameOf };
}

/** 받는 사람 화면. 모르는 값이 하나라도 있으면 null. 모르는 매장이면 값만 적지 않는다. */
export function parseAsk(search, index) {
  const params = read(search);
  const found = base(params, index);
  if (!found || params.has('p')) return null;
  const choices = params.getAll('c');
  if (choices.length > MAX_CHOICES || new Set(choices).size !== choices.length) return null;
  if (choices.some((id) => !found.allowed.includes(id))) return null;
  const place = index.places?.includes(params.get('m')) ? params.get('m') : null;
  return { shelf: found.shelf, wanted: found.wanted, choices: choices.map(found.nameOf), place };
}

/** 답을 받은 화면 */
export function parseReply(search, index) {
  const params = read(search);
  const found = base(params, index);
  if (!found || params.has('c') || params.has('m')) return null;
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

/** 명단 링크를 짧게 하려고 매대 주소를 네 글자로 줄인다. 같은 주소는 언제나 같은 글자가 된다. */
export function codeOf(slug) {
  let hash = 0x811c9dc5;
  for (const char of slug) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  return (hash % 36 ** 4).toString(36).padStart(4, '0');
}

/** 직접 적은 물건 이름. 기호와 주소는 남기지 않는다. */
export const plainWords = (text) => [...String(text).normalize('NFC').replace(/[^\p{L}\p{N} %.,()+-]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, MAX_WORDS).join('');

/** lines: { slug, id, subs: [id] } 또는 { words } */
export function listQuery(lines) {
  const query = new URLSearchParams();
  for (const line of lines) query.append('l', line.words ? `~${line.words}` : [codeOf(line.slug), line.id, ...line.subs].join('.'));
  return `?${query}`;
}

/** 명단을 읽는다. 새 측정에서 빠진 품목은 lost로 세고 나머지를 보여 준다. 읽을 것이 하나도 없으면 null */
export function parseList(search, index) {
  const raw = read(search).getAll('l').slice(0, MAX_LINES);
  const byCode = new Map(Object.keys(index.shelves).map((slug) => [codeOf(slug), slug]));
  const lines = raw.map((text) => {
    if (text.startsWith('~')) return plainWords(text.slice(1)) ? { words: plainWords(text.slice(1)), subs: [] } : null;
    const [code, id, ...subs] = text.split('.');
    const slug = byCode.get(code);
    const shelf = index.shelves[slug];
    if (!shelf || !Object.hasOwn(shelf.subs, id)) return null;
    const known = [...new Set(subs)].filter((sub) => shelf.subs[id].includes(sub));
    return { slug, id, subs: known, missing: subs.length - known.length };
  });
  const kept = lines.filter(Boolean);
  if (!kept.length) return null;
  return { lines: kept, lost: lines.length - kept.length + kept.reduce((sum, line) => sum + (line.missing ?? 0), 0) };
}

export const nameOfLine = (line, index) => line.words ?? index.shelves[line.slug].names[line.id];
const subNames = (line, index) => line.subs.map((id) => index.shelves[line.slug].names[id]);

export function listMessage(lines, index) {
  const each = lines.map((line) => (line.words ? line.words : `${nameOfLine(line, index)}(${line.subs.length ? `없으면 ${subNames(line, index).join(', ')}` : '없으면 안 사도 돼'})`));
  return `장보기 부탁: ${each.join(', ')}`;
}

/** done: 줄마다 'got'(샀음), 'none'(못 샀음), 대신 산 대타의 id */
export function doneMessage(lines, done, index) {
  const names = (state) => lines.filter((_, i) => done[i] === state).map((line) => nameOfLine(line, index));
  const swapped = lines.flatMap((line, i) => (done[i] && !['got', 'none'].includes(done[i]) ? [`${nameOfLine(line, index)} 대신 ${index.shelves[line.slug].names[done[i]]}`] : []));
  const rows = [['샀어', names('got')], ['대타', swapped], ['없어서 못 샀어', names('none')]].filter(([, list]) => list.length);
  return `장 다 봤어.\n${rows.map(([label, list]) => `${label}: ${list.join(', ')}`).join('\n')}`;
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
