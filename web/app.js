import { $, base, el, keep, kept, loadIndex, loadSaved, openLink, packFigure, page, priceOf, send, setUpHits, won } from './base.js';
import { openCall, playCall } from './call.js';
import { find } from './find.mjs';
import { askMessage, askQuery, DECLINE, parseAsk, parseReply, readSaved, replyMessage, replyQuery } from './share.mjs';

function setUpScene(scene) {
  const ours = loadSaved().find((entry) => entry.shelf === scene.dataset.shelf && entry.wanted.id === scene.dataset.wanted)?.pick.id;
  if (ours) $(`.pack[data-id="${CSS.escape(ours)}"] + .tag .count`, scene)?.append(el('span', { className: 'ours', textContent: '우리 집 대타' }));
  const button = $('[data-send]', scene);
  const hint = $('.hint', scene);
  const guide = hint.textContent;
  const packs = [...scene.querySelectorAll('.pack')];
  const chosen = () => packs.filter((pack) => pack.getAttribute('aria-pressed') === 'true');
  const update = () => {
    const n = chosen().length;
    button.textContent = n === 1 ? '이거 살지 물어보기' : n ? `${n}개 중에 뭐 살지 물어보기` : '대타도 없다고 알리기';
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
    const place = $('[data-place][aria-pressed="true"]')?.dataset.place;
    const url = new URL(`${base}ask/${askQuery({ shelf, wanted, choices: choices.map(({ id }) => id), place })}`, location.href);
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
      line.dataset.now = price ? won(price) : '';
      line.textContent = price ? `${place} ${line.dataset.now}` : '';
    });
  };
  const start = buttons.find((each) => each.dataset.place === kept('at')) ?? buttons[0];
  show(start.dataset.place);
  if (start !== buttons[0]) start.parentElement.parentElement.scrollLeft = start.offsetLeft - 16;
  buttons.forEach((button) => button.addEventListener('click', () => {
    show(button.dataset.place);
    keep('at', button.dataset.place);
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
      panels.forEach((panel, n) => {
        panel.hidden = n !== i;
        panel.classList.add('turned'); // 처음 열 때는 움직이지 않고, 이유를 바꾼 뒤부터 전광판 이름이 넘어간다.
      });
      $('h2 a', section).href = link.href;
      $('.announce mark').replaceWith(el('mark', { textContent: $('.board li span', panels[i]).textContent })); // 새로 넣어야 넘어가는 움직임이 다시 시작된다.
    });
  });
}

const setUpFind = (form) =>
  setUpHits(form, {
    search: find,
    row: ({ name, label, path }) => el('a', { href: base + encodeURI(path) }, el('b', { textContent: name }), el('span', { textContent: label })),
    failed: [el('a', { href: `${base}#shelves`, textContent: '매대에서 고르기' })],
    none: (text) => [`「${text}」: 최근 8주의 AI 답에서 고른 품목에 없습니다. `, el('a', { href: `${base}#shelves`, textContent: '매대에서 고르기' })],
  });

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
      if (row.state === 'missing') line.append(el('span', { className: 'note', textContent: '이번 주 자료에 없는 품목' }));
      return line;
    }),
  );
  section.hidden = false;
}

const oldLink = () => [
  el('h1', { textContent: '이 링크로는 후보를 찾을 수 없습니다' }),
  el('p', { className: 'lead', textContent: '링크가 잘렸거나 이번 주 자료에서 품목이 빠졌습니다. 메시지에 적힌 품목을 보고 답해 주세요.' }),
  el('p', {}, el('a', { className: 'button', href: base, textContent: '매대에서 다시 고르기' })),
];

function sourceTo(slug) {
  const source = $('.source a');
  source.href = source.href.replace(/\/c\/.*$/, `/q/${encodeURIComponent(slug)}`);
}

function pointSource(index) {
  const slug = new URLSearchParams(location.search).get('s') ?? '';
  if (Object.hasOwn(index.shelves, slug)) sourceTo(slug);
}

function renderAsk(index) {
  pointSource(index);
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
  const place = asked.place ?? (trying ? index.places[0] : null);
  const priced = asked.choices.some(({ id }) => priceOf(shelf, id, place));
  const tag = (choice) => {
    const price = priceOf(shelf, choice.id, place);
    return el('span', { className: 'full' }, el('strong', { textContent: choice.name }), ...(priced ? [el('small', { textContent: price ? `${place} ${price}` : '조사된 값 없음' })] : []));
  };
  return [
    ...(trying ? [el('p', { className: 'trying', textContent: '부탁한 사람이 링크를 열면 보는 화면입니다. 하나를 고르면 장 보는 사람이 받는 답장 화면으로 넘어갑니다.' })] : []),
    el('p', { className: 'where', textContent: `${asked.shelf.label} 매대` }),
    el('h1', { className: 'missing', textContent: `${asked.wanted.name} 없대요` }),
    el('p', { className: 'lead', textContent: asked.choices.length ? '매대에 있는 것 가운데 하나를 골라 답장하세요.' : '매대에 대신 살 만한 것도 없다고 합니다.' }),
    el('div', { className: 'choices' }, ...asked.choices.map((choice) => el('button', { type: 'button', className: 'choice', onclick: () => answer(choice) }, packFigure(shelf, asked.wanted, choice), tag(choice), el('b', { textContent: '이걸로 사 와' })))),
    el('button', { type: 'button', className: 'plain', textContent: '그냥 와', onclick: () => answer(null) }),
    status,
    ...(priced ? [el('p', { className: 'where', textContent: `값은 한국소비자원이 ${place}에서 조사한 값의 중앙값입니다. 매장마다 다를 수 있습니다.` })] : []),
  ];
}

function renderReply(index) {
  pointSource(index);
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
    const entry = { shelf: reply.shelf.slug, wanted: reply.wanted, pick: reply.pick, first: shelf.subs[reply.wanted.id][0], week: index.week };
    const rest = loadSaved().filter((old) => old.shelf !== entry.shelf || old.wanted.id !== entry.wanted.id);
    const done = keep('saved', [entry, ...rest].slice(0, 30));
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

/** 연결이 끊긴 채 처음 여는 품목. 받아 둔 목록에 있으면 대타를 부를 수 있다. */
function renderOffline(index) {
  const path = decodeURI(location.pathname).slice(base.length);
  const shelves = Object.values(index.shelves);
  const shelf = shelves.find((each) => path.startsWith(each.path));
  const id = shelf && Object.keys(shelf.paths).find((each) => shelf.paths[each] === path);
  if (!shelf) return [el('h1', { textContent: '연결이 끊겼습니다' }), el('p', { className: 'lead', textContent: '이 화면은 인터넷에 연결되면 볼 수 있습니다. 첫 화면에서 품목 이름을 찾으면 연결 없이도 대타를 부릅니다.' }), el('p', {}, el('a', { className: 'button', href: base, textContent: '첫 화면으로 가기' }))];
  if (!id) return [el('h1', { textContent: shelf.label }), el('p', { className: 'lead', textContent: '찾던 물건을 누르세요.' }), el('ul', { className: 'names' }, ...Object.entries(shelf.paths).map(([each, to]) => el('li', {}, el('a', { href: base + encodeURI(to) }, el('b', { textContent: shelf.names[each] })))))];
  const place = kept('at') ?? index.places[0];
  const players = shelf.subs[id].map((each) => ({ id: each, name: shelf.names[each], price: priceOf(shelf, each, place) }));
  const status = el('p', { className: 'copied', hidden: true });
  const wanted = { id, name: shelf.names[id] };
  const call = el('button', { type: 'button', className: 'call', textContent: '대타 부르기' });
  call.addEventListener('click', async () => {
    const found = await openCall({ wanted: wanted.name, players });
    if (found) send(askMessage({ wanted, choices: players.filter((each) => found.includes(each.id)) }), new URL(`${base}ask/${askQuery({ shelf: Object.keys(index.shelves).find((slug) => index.shelves[slug] === shelf), wanted: id, choices: found, place })}`, location.href).href, status);
  });
  return [
    el('p', { className: 'where', textContent: `${shelf.label} 매대` }),
    el('h1', { className: 'missing', textContent: `${wanted.name} 없을 때` }),
    el('div', { className: 'board' }, el('p', { className: 'for', textContent: `${wanted.name} 대신` }), el('ol', {}, ...players.map((each) => el('li', { textContent: each.name }))), call),
    status,
  ];
}

/** 안내는 끊겼을 때만 적는다. 미리 적어 두면 HTML만 읽는 검색 로봇에는 고장 난 화면으로 보인다. */
const showConnection = () => {
  const line = $('[data-offline]');
  line.hidden = navigator.onLine;
  line.textContent = navigator.onLine ? '' : '연결이 끊겼습니다. 전에 받아 둔 자료로 보여 줍니다.';
};
addEventListener('online', showConnection);
addEventListener('offline', showConnection);
showConnection();
navigator.serviceWorker?.register(`${base}sw.js`).catch(() => {}); // 막아 둔 브라우저에서는 연결이 있을 때만 쓴다.

document.querySelectorAll('.scene').forEach(setUpScene);
if ($('[data-places]')) setUpPlaces($('[data-places]'));
if (page === 'home') {
  setUpFind($('[data-find]'));
  setUpSaved($('[data-saved]'));
  if ($('.why')) setUpWhy($('.why'));
}
const byMessage = { slow: '연결이 느립니다. 메시지에 적힌 품목으로 먼저 답해도 됩니다.', failed: '연결을 확인하고 다시 열어 주세요. 메시지에 적힌 품목으로 답해도 됩니다.' };
if (page === 'ask') openLink($('#ask'), renderAsk, byMessage);
if (page === 'reply') openLink($('#reply'), renderReply, byMessage);
if (page === 'offline') openLink($('#offline'), renderOffline, { slow: '', failed: '받아 둔 자료가 없습니다. 연결된 뒤에 다시 열어 주세요.' });
if (page === 'list') import('./list.js').then(({ setUpList }) => setUpList($('#list')));
if (page === 'missing') {
  // 품목 이름은 주마다 바뀔 수 있다. 같은 질문의 매대가 있으면 그리로 보낸다.
  const slug = location.pathname.slice(base.length).match(/^s\/([^/]+)\//)?.[1];
  loadIndex().then(({ shelves }) => {
    const shelf = Object.hasOwn(shelves, slug ?? '') && shelves[slug];
    if (!shelf) return;
    $('main .button').before(el('a', { className: 'button', href: `${base}s/${slug}/`, textContent: `${shelf.label} 매대로 가기` }), ' ');
    sourceTo(slug);
  }, () => {});
}
