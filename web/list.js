import { $, base, el, keep, kept, loadIndex, loadSaved, openLink, priceOf, send, setUpHits } from './base.js';
import { openCall } from './call.js';
import { find } from './find.mjs';
import { doneMessage, listMessage, listQuery, MAX_LINES, nameOfLine, parseList, plainWords } from './share.mjs';

const status = () => el('p', { className: 'copied', role: 'status', hidden: true });

/** 부탁하는 사람: 살 것을 적고, 품절이면 살 대타를 차례대로 고른다. */
async function setUpBuild(root) {
  const form = $('[data-add]', root);
  const box = $('[data-lines]', root);
  const sample = [...box.childNodes];
  let lines = [];
  let index;

  const draw = () => {
    keep('lines', lines);
    if (!lines.length) {
      const fill = el('button', { type: 'button', className: 'send', textContent: '이 예시로 채우기' });
      fill.addEventListener('click', () => { lines = JSON.parse(root.dataset.example); draw(); });
      return box.replaceChildren(...sample, fill);
    }
    const query = listQuery(lines);
    const told = status();
    const go = el('button', { type: 'button', className: 'send ready', textContent: `${lines.length}개 적은 명단 보내기` });
    go.addEventListener('click', () => send(listMessage(lines, index), new URL(`${base}list/${query}`, location.href).href, told));
    box.replaceChildren(
      el('h2', { textContent: '장보기 명단' }),
      el('ol', {}, ...lines.map(rowOf)),
      el('div', { className: 'go' }, go),
      told,
      el('p', { className: 'peek' }, el('a', { href: `${base}list/${query}`, textContent: '장 보는 사람이 받는 화면 보기' })),
    );
    return undefined;
  };

  const rowOf = (line) => {
    const name = nameOfLine(line, index);
    const drop = el('button', { type: 'button', className: 'drop', textContent: '빼기', ariaLabel: `${name} 빼기` });
    drop.addEventListener('click', () => { lines = lines.filter((each) => each !== line); draw(); });
    const row = el('li', {}, el('b', { textContent: name }), drop);
    if (line.words) return row;
    const shelf = index.shelves[line.slug];
    const chips = shelf.subs[line.id].map((id) => {
      const turn = line.subs.indexOf(id) + 1;
      const chip = el('button', { type: 'button', className: 'chip', ariaPressed: String(turn > 0) }, ...(turn ? [el('i', { textContent: turn })] : []), shelf.names[id]);
      chip.addEventListener('click', () => {
        line.subs = turn ? line.subs.filter((each) => each !== id) : [...line.subs, id];
        draw();
      });
      return chip;
    });
    row.append(el('div', { className: 'chips' }, el('span', { textContent: line.subs.length ? '품절이면 살 것(누른 순서대로)' : '대타 없음. 고르려면 누르세요.' }), ...chips));
    return row;
  };

  const add = (line) => {
    const same = (each) => (line.words ? each.words === line.words : each.id === line.id && each.slug === line.slug);
    if (!lines.some(same) && lines.length < MAX_LINES) lines.push(line);
    draw();
    hits.clear();
  };
  /** 저장해 둔 "우리 집 대타"가 있으면 그것을, 없으면 첫 대타를 골라 둔다. */
  const withSub = ({ slug, id }) => {
    const { subs } = index.shelves[slug];
    const ours = loadSaved().find((entry) => entry.shelf === slug && entry.wanted.id === id)?.pick.id;
    return { slug, id, subs: [subs[id].includes(ours) ? ours : subs[id][0]] };
  };
  const pick = (label, name, note, onclick) => el('button', { type: 'button', ariaLabel: label, onclick }, el('b', { textContent: name }), el('span', { textContent: note }));
  const hits = setUpHits(form, {
    search: (found, text) => find(found, text).filter((row) => row.id).slice(0, 6),
    row: (row) => pick(`${row.name} 적기`, row.name, row.label, () => add(withSub(row))),
    extra: (text) => (plainWords(text) ? [pick(`“${plainWords(text)}” 그대로 넣기`, plainWords(text), '대타 없음', () => add({ words: plainWords(text), subs: [] }))] : []),
    none: () => ['살 물건을 적어 주세요.'],
  });

  try {
    index = await loadIndex();
  } catch {
    return box.replaceChildren(el('p', { className: 'lead', textContent: '대타 자료를 받지 못했습니다. 연결을 확인하고 다시 열어 주세요.' }), el('button', { type: 'button', className: 'send', textContent: '다시 열기', onclick: () => location.reload() }));
  }
  lines = (kept('lines') ?? []).filter((line) => line?.words || index.shelves[line?.slug]?.subs[line.id]).map((line) => (line.words ? line : { ...line, subs: line.subs.filter((id) => index.shelves[line.slug].subs[line.id].includes(id)) }));
  return draw();
}

/** 장 보는 사람: 담은 것은 [담았어], 없으면 [없어]를 누른다. [없어]를 누르면 정해 둔 대타를 부른다. */
function renderShop(index) {
  const list = parseList(location.search, index);
  if (!list) {
    return [
      el('h1', { textContent: '이 링크로는 명단을 열 수 없습니다' }),
      el('p', { className: 'lead', textContent: '링크가 잘렸거나 이번 주 자료에서 품목이 빠져 명단을 열 수 없습니다. 메시지에 적힌 품목을 보고 장을 보세요.' }),
      el('p', {}, el('a', { className: 'button', href: `${base}list/`, textContent: '새 명단 만들기' })),
    ];
  }
  const { lines, lost } = list;
  const before = kept('done');
  const done = before?.of === location.search ? before.done : [];
  const box = el('div', { className: 'lineup shop' });
  const told = status();
  let just = -1; // 방금 바꾼 줄만 움직인다.

  const settle = (i, value) => {
    done[i] = value;
    just = i;
    keep('done', { of: location.search, done });
    draw();
  };
  const missing = async (i) => {
    const line = lines[i];
    if (!line.subs.length) return settle(i, 'none');
    const shelf = index.shelves[line.slug];
    const place = kept('at');
    const found = await openCall({
      wanted: nameOfLine(line, index),
      players: line.subs.map((id) => ({ id, name: shelf.names[id], price: priceOf(shelf, id, place) })),
      need: 1,
      ending: (ids) => (ids.length ? { button: '이걸로 담기', status: '부탁한 사람이 정해 둔 대타입니다.', back: '명단으로 돌아가기' } : { button: '못 샀다고 적기', status: '정해 둔 대타도 매대에 없습니다.', back: '명단으로 돌아가기' }),
    });
    return found && settle(i, found[0] ?? 'none');
  };
  const button = (textContent, className, onclick) => el('button', { type: 'button', textContent, className, onclick });
  const rowOf = (line, i) => {
    const name = nameOfLine(line, index);
    const names = line.subs.map((id) => index.shelves[line.slug].names[id]);
    const state = done[i];
    if (!state) return el('li', {}, el('b', { textContent: name }), el('span', { textContent: line.words ? '' : names.length ? `없으면 ${names.join(', ')}` : '없으면 안 사도 돼' }), el('div', { className: 'two' }, button('없어', 'no', () => missing(i)), button('담았어', 'yes', () => settle(i, 'got'))));
    const swapped = !['got', 'none'].includes(state);
    return el('li', { className: `${swapped ? 'swap' : state}${i === just ? ' now-in' : ''}` }, ...(swapped ? [el('s', { textContent: name }), el('b', { textContent: index.shelves[line.slug].names[state] })] : [el('b', { textContent: name })]), el('span', { textContent: swapped ? '대타로 담음' : state === 'got' ? '담음' : '없어서 못 삼' }), button('되돌리기', 'undo', () => settle(i, null)));
  };
  const draw = () => {
    const left = lines.filter((_, i) => !done[i]).length;
    const tell = button(left ? `장 다 봤다고 알리기(${left}개 남음)` : '장 다 봤다고 알리기', left ? 'send' : 'send ready', () => send(doneMessage(lines, done, index), null, told));
    tell.disabled = left > 0;
    box.replaceChildren(el('div', { className: 'head' }, el('h1', { textContent: '장보기 명단' }), el('p', { textContent: `${lines.length - left} / ${lines.length}` })), el('ol', {}, ...lines.map(rowOf)), el('div', { className: 'go' }, tell));
  };
  draw();
  return [
    ...(lost ? [el('p', { className: 'trying', textContent: `읽지 못한 품목이 ${lost}개 있습니다. 메시지에 적힌 품목도 함께 보세요.` })] : []),
    box,
    told,
    el('p', { className: 'again' }, el('a', { href: `${base}list/`, textContent: '새 명단 만들기' })),
  ];
}

export function setUpList(root) {
  if (!new URLSearchParams(location.search).has('l')) return setUpBuild(root);
  root.classList.add('shopping');
  const build = $('[data-build]', root);
  build.replaceChildren(el('p', { className: 'lead', textContent: '명단을 여는 중입니다.' }));
  build.firstChild.dataset.wait = '';
  return openLink(build, renderShop, { slow: '연결이 느립니다. 메시지에 적힌 품목을 보고 먼저 장을 봐도 됩니다.', failed: '연결을 확인하고 다시 열어 주세요. 메시지에 적힌 품목을 보고 장을 봐도 됩니다.' });
}
