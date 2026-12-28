import { openCall, playCall } from './call.js';
import { packSvg } from './packs.mjs';
import { askMessage, askQuery, DECLINE, parseAsk, parseReply, readSaved, replyMessage, replyQuery } from './share.mjs';

const { base, page } = document.body.dataset;
const SAVED_KEY = 'pumjeol-daeta.saved';
const PLACE_KEY = 'pumjeol-daeta.place';
const $ = (selector, root = document) => root.querySelector(selector);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

let indexPromise;
function loadIndex() {
  indexPromise ??= fetch(`${base}names.json`, { signal: AbortSignal.timeout(20000) }).then((response) => {
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  });
  return indexPromise.catch((error) => {
    indexPromise = undefined;
    throw error;
  });
}

function loadSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((entry) => entry?.wanted?.id && entry.pick?.name) : [];
  } catch {
    return [];
  }
}

function save(entry) {
  const rest = loadSaved().filter((old) => old.shelf !== entry.shelf || old.wanted.id !== entry.wanted.id);
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify([entry, ...rest].slice(0, 30)));
    return true;
  } catch {
    return false;
  }
}

/** 공유 창 → 복사 → 직접 복사할 글상자 순으로 넘어간다. */
async function send(text, url, status) {
  if (navigator.share) {
    try {
      await navigator.share({ text, url });
      status.textContent = '보냈습니다. 받은 사람이 링크를 열면 바로 볼 수 있습니다.';
      status.hidden = false;
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  const full = `${text}\n${url}`;
  try {
    await navigator.clipboard.writeText(full);
    status.textContent = '메시지를 복사했습니다. 대화창에 붙여 넣으세요.';
  } catch {
    const box = el('textarea', { value: full, readOnly: true, rows: 4 });
    status.replaceChildren('공유 창이 열리지 않습니다. 아래 글을 길게 눌러 복사하세요.', box);
    box.select();
  }
  status.hidden = false;
}

function setUpScene(scene) {
  const ours = loadSaved().find((entry) => entry.shelf === scene.dataset.shelf && entry.wanted.id === scene.dataset.wanted)?.pick.id;
  if (ours) $(`.pack[data-id="${CSS.escape(ours)}"] + .tag`, scene)?.append(el('span', { className: 'ours', textContent: '우리 집 대타' }));
  const button = $('[data-send]', scene);
  const hint = $('.hint', scene);
  const guide = hint.textContent;
  const packs = [...scene.querySelectorAll('.pack')];
  const chosen = () => packs.filter((pack) => pack.getAttribute('aria-pressed') === 'true');
  const update = () => {
    const n = chosen().length;
    button.textContent = n ? `${n}개 중에 뭐 살지 물어보기` : '없다고 알리기';
    button.classList.toggle('ready', n > 0);
    scene.classList.toggle('chosen', n > 0);
    hint.textContent = n ? `${n}개를 골랐습니다. 더 있으면 마저 누르세요.` : guide;
  };
  for (const pack of packs) {
    pack.addEventListener('click', () => {
      pack.setAttribute('aria-pressed', String(pack.getAttribute('aria-pressed') !== 'true'));
      update();
    });
  }
  const askNow = () => {
    const choices = chosen().map((pack) => ({ id: pack.dataset.id, name: pack.dataset.name }));
    const { shelf, wanted, wantedName } = scene.dataset;
    const url = new URL(`${base}ask/${askQuery({ shelf, wanted, choices: choices.map(({ id }) => id) })}`, location.href);
    return send(askMessage({ wanted: { name: wantedName }, choices }), url.href, $('.copied', scene));
  };
  button.addEventListener('click', askNow);
  $('[data-call]', scene).addEventListener('click', async () => {
    const found = await openCall({ wanted: scene.dataset.wantedName, players: playersIn(scene) });
    if (!found) return;
    packs.forEach((pack) => pack.setAttribute('aria-pressed', String(found.includes(pack.dataset.id))));
    update();
    button.scrollIntoView({ block: 'center' });
    askNow();
  });
  update();
}

/** 매대에 놓인 대타와, 고른 매장에서 조사된 값 */
function playersIn(scene) {
  return [...scene.querySelectorAll('.pack')].map((pack) => {
    const price = $('.price', pack.nextElementSibling);
    return { id: pack.dataset.id, name: pack.dataset.name, price: price?.dataset.now ?? '' };
  });
}

/** 매장을 고르면 이름표의 값을 바꾼다. */
function setUpPlaces(section) {
  const buttons = [...section.querySelectorAll('[data-place]')];
  const show = (place) => {
    buttons.forEach((each) => each.setAttribute('aria-pressed', String(each.dataset.place === place)));
    document.querySelectorAll('.price').forEach((line) => {
      const price = JSON.parse(line.dataset.at)[place];
      line.dataset.now = price ? `${price.toLocaleString('ko-KR')}원` : '';
      line.textContent = price ? `${place} ${line.dataset.now}` : '';
    });
  };
  let kept;
  try {
    kept = localStorage.getItem(PLACE_KEY);
  } catch {
    // 저장소를 막아 둔 브라우저에서는 처음 매장으로 시작한다.
  }
  const start = buttons.find((each) => each.dataset.place === kept) ?? buttons[0];
  show(start.dataset.place);
  if (start !== buttons[0]) start.parentElement.parentElement.scrollLeft = start.offsetLeft - 16;
  buttons.forEach((button) => button.addEventListener('click', () => {
    show(button.dataset.place);
    try {
      localStorage.setItem(PLACE_KEY, button.dataset.place);
    } catch {
      // 이번 화면에서만 바꾼다.
    }
  }));
}

/** 첫 화면에서 이유를 누르면 그 자리에서 매대를 바꾼다. */
function setUpWhy(section) {
  const links = [...section.querySelectorAll('a')];
  const panels = [...document.querySelectorAll('.panel')];
  links.forEach((link, i) => {
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      links.forEach((each, n) => (n === i ? each.setAttribute('aria-current', 'true') : each.removeAttribute('aria-current')));
      panels.forEach((panel, n) => { panel.hidden = n !== i; });
      $('.missing a').href = link.href;
    });
  });
}

function setUpFind(form) {
  form.hidden = false;
  const input = $('input', form);
  const hits = $('[data-hits]', form);
  const squash = (text) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    $('a', hits)?.click();
  });
  input.addEventListener('input', async () => {
    const wanted = squash(input.value);
    if (!wanted) return hits.replaceChildren();
    let index;
    const slow = setTimeout(() => hits.replaceChildren(el('li', {}, '목록을 받는 중입니다. 아래 매대에서 바로 골라도 됩니다.')), 1500);
    try {
      index = await loadIndex();
    } catch {
      return hits.replaceChildren(el('li', {}, '목록을 받지 못했습니다. 아래 매대에서 골라 주세요.'));
    } finally {
      clearTimeout(slow);
    }
    if (squash(input.value) !== wanted) return undefined;
    const shelves = Object.values(index.shelves);
    const rows = [
      ...shelves.flatMap((shelf) =>
        Object.entries(shelf.paths)
          .filter(([id]) => squash(shelf.names[id]).includes(wanted))
          .map(([id, path]) => ({ name: shelf.names[id], label: shelf.label, path })),
      ),
      ...shelves.filter((shelf) => squash(shelf.label).includes(wanted)).map((shelf) => ({ name: shelf.label, label: '매대', path: shelf.path })),
    ];
    if (!rows.length) {
      return hits.replaceChildren(el('li', {}, `「${input.value.trim()}」: 최근 8주 답에 거의 나오지 않았습니다. `, el('a', { href: `${base}#shelves`, textContent: '매대에서 고르기' })));
    }
    return hits.replaceChildren(
      ...rows.slice(0, 8).map((row) => el('li', {}, el('a', { href: base + encodeURI(row.path) }, el('b', { textContent: row.name }), el('span', { textContent: row.label })))),
    );
  });
}

async function setUpSaved(section) {
  const saved = loadSaved();
  if (!saved.length) return;
  let rows = saved.map((entry) => ({ ...entry, state: 'same' }));
  let pathOf = () => null;
  try {
    const index = await loadIndex();
    rows = readSaved(saved, index);
    pathOf = (row) => index.shelves[row.shelf]?.paths[row.wanted.id];
  } catch {
    // 목록을 못 받아도 저장해 둔 이름은 보여 준다.
  }
  $('ul', section).replaceChildren(
    ...rows.map((row) => {
      const path = pathOf(row);
      const line = el('li', {}, path ? el('a', { href: base + encodeURI(path) }, el('b', { textContent: row.wanted.name })) : el('b', { textContent: row.wanted.name }), ' 없으면 ', el('b', { textContent: row.pick.name }));
      if (row.state === 'changed') line.append(el('span', { className: 'note', textContent: `이번 주 첫 대타는 ${row.nowFirst.name}` }));
      if (row.state === 'missing') line.append(el('span', { className: 'note', textContent: '이번 측정에는 없는 품목' }));
      return line;
    }),
  );
  section.hidden = false;
}

function packFigure(shelf, wanted, choice) {
  const order = shelf.subs[wanted.id].indexOf(choice.id);
  const figure = el('span', { className: 'figure' });
  figure.innerHTML = packSvg(shelf.pack, order); // 직접 그린 그림만 들어간다. 이름은 아래에서 글자로 넣는다.
  figure.append(el('span', { className: 'label', textContent: choice.name }));
  return figure;
}

async function setUpLink(root, render) {
  const slow = setTimeout(() => {
    $('[data-wait]', root).textContent = '연결이 느립니다. 메시지에 적힌 품목으로 먼저 답해도 됩니다.';
  }, 4000);
  try {
    const index = await loadIndex();
    root.replaceChildren(...render(index));
    const slug = new URLSearchParams(location.search).get('s') ?? '';
    const source = $('.source a');
    if (Object.hasOwn(index.shelves, slug)) source.href = source.href.replace(/\/c\/.*$/, `/q/${encodeURIComponent(slug)}`);
  } catch {
    root.replaceChildren(
      el('h1', { textContent: '후보를 받지 못했습니다' }),
      el('p', { className: 'lead', textContent: '연결을 확인하고 다시 열어 주세요. 메시지에 적힌 품목으로 답해도 됩니다.' }),
      el('button', { className: 'send ready', textContent: '다시 열기', onclick: () => location.reload() }),
    );
  } finally {
    clearTimeout(slow);
  }
}

const oldLink = () => [
  el('h1', { textContent: '이 링크로는 후보를 찾을 수 없습니다' }),
  el('p', { className: 'lead', textContent: '링크가 잘렸거나 새 측정에서 빠진 품목입니다. 메시지에 적힌 품목을 보고 답해 주세요.' }),
  el('p', {}, el('a', { className: 'button', href: base, textContent: '매대에서 다시 고르기' })),
];

function renderAsk(index) {
  const asked = parseAsk(location.search, index);
  if (!asked) return oldLink();
  const shelf = index.shelves[asked.shelf.slug];
  const status = el('p', { className: 'copied', hidden: true });
  const trying = location.hash === '#try'; // 첫 화면에서 미리 보러 온 경우. 보내지 않고 답장 화면으로 바로 간다.
  const answer = (pick) => {
    const url = new URL(`${base}reply/${replyQuery({ shelf: asked.shelf.slug, wanted: asked.wanted.id, pick: pick?.id ?? DECLINE })}`, location.href);
    if (trying) return location.assign(url);
    return send(replyMessage({ wanted: asked.wanted, pick }), url.href, status);
  };
  return [
    ...(trying ? [el('p', { className: 'trying', textContent: '부탁한 사람이 링크를 열면 보는 화면입니다. 하나를 고르면 장 보는 사람이 받는 답장 화면으로 넘어갑니다.' })] : []),
    el('p', { className: 'where', textContent: `${asked.shelf.label} 매대` }),
    el('h1', { className: 'missing', textContent: `${asked.wanted.name} 없대요` }),
    el('p', { className: 'lead', textContent: asked.choices.length ? '매대에 남아 있는 물건입니다. 하나를 누르면 답장이 만들어집니다.' : '매대에 대신 살 만한 것도 없다고 합니다.' }),
    el('div', { className: 'choices' }, ...asked.choices.map((choice) => el('button', { type: 'button', className: 'choice', onclick: () => answer(choice) }, packFigure(shelf, asked.wanted, choice), el('span', { className: 'full', textContent: choice.name }), el('b', { textContent: '이걸로 사 와' })))),
    el('button', { type: 'button', className: 'plain', textContent: '그냥 와', onclick: () => answer(null) }),
    status,
  ];
}

function renderReply(index) {
  const reply = parseReply(location.search, index);
  if (!reply) return oldLink();
  const shelf = index.shelves[reply.shelf.slug];
  if (!reply.pick) {
    return [
      el('h1', { className: 'missing', textContent: '그냥 와도 된대요' }),
      el('p', { className: 'lead', textContent: `${reply.wanted.name} 대신 사 오지 않아도 됩니다.` }),
      el('p', {}, el('a', { className: 'button', href: base, textContent: '다른 물건 찾기' })),
    ];
  }
  const button = el('button', { type: 'button', className: 'send ready', textContent: '우리 집 대타로 저장' });
  button.addEventListener('click', () => {
    const done = save({ shelf: reply.shelf.slug, wanted: reply.wanted, pick: reply.pick, first: shelf.subs[reply.wanted.id][0], week: index.week });
    button.disabled = done;
    button.textContent = done ? '저장했습니다. 첫 화면에서 볼 수 있습니다.' : '이 브라우저에는 저장할 수 없습니다';
  });
  const call = el('button', { type: 'button', className: 'call', textContent: '발표 듣기' });
  call.addEventListener('click', async () => {
    call.disabled = true;
    await playCall(reply.wanted.name, reply.pick.name);
    call.disabled = false;
  });
  return [
    el('div', { className: 'board won' }, el('p', { className: 'for', textContent: `${reply.wanted.name} 대신, 대타` }), el('h1', { textContent: reply.pick.name }), call),
    el('div', { className: 'bought' }, packFigure(shelf, reply.wanted, reply.pick)),
    button,
    el('p', { className: 'again' }, el('a', { href: base + encodeURI(shelf.paths[reply.wanted.id]), textContent: '다른 대타 보기' })),
  ];
}

document.querySelectorAll('.scene').forEach(setUpScene);
if ($('[data-places]')) setUpPlaces($('[data-places]'));
if (page === 'home') {
  setUpFind($('[data-find]'));
  setUpSaved($('[data-saved]'));
  if ($('.why')) setUpWhy($('.why'));
}
if (page === 'ask') setUpLink($('#ask'), renderAsk);
if (page === 'reply') setUpLink($('#reply'), renderReply);
