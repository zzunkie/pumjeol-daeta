import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MIN_TOGETHER, SHOWN, SITE_NAME, SMOOTHING } from './config.mjs';
import { categoryUrl, entityUrl, esc, koreanDate, layout, placeList, priceSource, questionUrl, shelfScene, shopFor, sourceLine } from './html.mjs';
import { goodOf } from './names.mjs';
import { CLEARLY, compareMarts } from './prices.mjs';
import { askQuery } from './share.mjs';
import { validateSnapshot } from './snapshot.mjs';

const SAFE_SLUG = /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,119}$/u;

const HOME_CARD = { name: 'home', title: '찾던 게 매대에 없을 때', line: '대신 살 것을 골라 물어보세요', pack: 'bag' };

const categoriesOf = (shelves) => [...new Map(shelves.map(({ category }) => [category.key, category])).values()];

/** 링크를 보냈을 때 미리보기로 뜨는 그림. scripts/og.mjs가 이 목록으로 web/og/를 그린다. */
export const cards = (snapshot) => [
  HOME_CARD,
  { name: 'findings', title: `매대 ${snapshot.shelves.length}개 집계 결과`, line: 'AI 답에 함께 나온 품목', pack: 'box' },
  { name: 'ask', title: '이 중에 뭐 살까?', line: '하나를 누르면 답장이 됩니다', pack: 'bag' },
  { name: 'reply', title: '답이 왔습니다', line: '고른 물건을 확인하세요', pack: 'bag' },
  ...categoriesOf(snapshot.shelves).map(({ key, name, pack }) => ({ name: `c-${key}`, title: name, line: '품절일 때 대신 살 것', pack })),
  ...snapshot.shelves.map((shelf) => ({ name: shelf.slug, title: shelf.label, line: '품절이면 뭘 살까', pack: shelf.category.pack })),
];

/** 공유 링크를 짧게 하려고 id 앞 8자를 쓴다. 한 매대에서 겹치면 전체를 쓴다. */
export function shortIds(ids) {
  const short = ids.map((id) => id.slice(0, 8));
  return new Map(ids.map((id, i) => [id, short.filter((s) => s === short[i]).length > 1 ? id : short[i]]));
}

/** 화면에 필요한 짧은 id와 주소를 붙인다. */
function prepare(snapshot, prices) {
  const shelves = snapshot.shelves.map((shelf) => {
    const short = shortIds(Object.keys(shelf.names));
    const pages = new Set(shelf.items.map((item) => item.id));
    const pageOf = (id) => (SAFE_SLUG.test(shelf.names[id].slug) ? shelf.names[id].slug.normalize('NFC') : short.get(id));
    const items = shelf.items.map((item) => ({
      ...item,
      short: short.get(item.id),
      path: `s/${shelf.slug}/${pageOf(item.id)}/`,
      subs: item.subs.map((sub) => ({ ...sub, short: short.get(sub.id) })),
      often: (item.often ?? []).map((id) => ({ id, short: short.get(id), often: true, own: shelf.items.find((each) => each.id === id).answers })),
    }));
    return { ...shelf, items, short, pages, path: `s/${shelf.slug}/` };
  });
  const marts = prices && compareMarts(prices, shelves.map((shelf) => ({ slug: shelf.slug, group: goodOf(shelf.slug), rows: shelf.items.map((item) => ({ id: item.id, name: shelf.names[item.id].name, answers: item.answers })) })));
  return { ...snapshot, prices, marts, shelves, bySlug: new Map(shelves.map((shelf) => [shelf.slug, shelf])) };
}

/** 받는 사람 화면과 이름 찾기가 읽는 작은 자료 */
export function browserIndex(site) {
  return {
    week: site.window.to,
    shelves: Object.fromEntries(
      site.shelves.map((shelf) => [
        shelf.slug,
        {
          label: shelf.label,
          path: shelf.path,
          pack: shelf.category.pack,
          names: Object.fromEntries(Object.entries(shelf.names).map(([id, info]) => [shelf.short.get(id), info.name])),
          subs: Object.fromEntries(shelf.items.map((item) => [item.short, [...item.subs, ...item.often].map((sub) => sub.short)])),
          alone: shelf.items.filter((item) => !item.subs.length).map((item) => item.short),
          paths: Object.fromEntries(shelf.items.map((item) => [item.short, item.path])),
        },
      ]),
    ),
  };
}

const href = (base, target) => esc(base + encodeURI(target));
const categoryPath = (key) => `c/${key}/`;

function changedList(shelves, base, max) {
  const rows = shelves.flatMap((shelf) =>
    shelf.items
      .filter((item) => item.previousFirst)
      .map((item) => ({
        together: item.subs[0].together,
        html: `<li><a href="${href(base, item.path)}"><b>${esc(shelf.names[item.id].name)}</b> 없을 때 <s>${esc(shelf.names[item.previousFirst].name)}</s> → ${esc(shelf.names[item.subs[0].id].name)}</a> <a class="q" href="${esc(questionUrl(shelf.slug))}">GenRank.com 질문</a></li>`,
      })),
  );
  // 함께 나온 답이 많은 것부터 놓는다.
  return { total: rows.length, html: rows.toSorted((x, y) => y.together - x.together).slice(0, max).map((row) => row.html).join('') };
}

/** 사려던 이유에 따라 첫 대타가 달라진 품목. 첫 대타와 함께 나온 답이 많은 것부터 놓는다. */
function reasonRows(site) {
  return site.findings.reasons.different
    .map(({ wanted, places }) => {
      const found = places
        .map(({ shelf: slug }) => ({ shelf: site.bySlug.get(slug), item: site.bySlug.get(slug).items.find((item) => item.id === wanted) }))
        .toSorted((x, y) => y.item.subs[0].together - x.item.subs[0].together);
      return { places: found, strength: found.at(-1).item.subs[0].together };
    })
    .toSorted((x, y) => y.strength - x.strength);
}

/** 매대가 겹치지 않게 골라 비슷한 품목만 늘어서지 않게 한다. */
function apart(rows, max, used = []) {
  const seen = new Set(used);
  const picked = [];
  for (const row of rows) {
    if (picked.length === max) break;
    if (row.places.some(({ shelf }) => seen.has(shelf.slug))) continue;
    row.places.forEach(({ shelf }) => seen.add(shelf.slug));
    picked.push(row);
  }
  return picked;
}

const reasonList = (rows, base) =>
  `<ul class="reasons">${rows
    .map(({ places }) => `<li><b>${esc(places[0].shelf.names[places[0].item.id].name)}</b> 없을 때${places.map(({ shelf, item }) => `<p><a href="${href(base, item.path)}"><span>${esc(shelf.label)}</span> → <b>${esc(shelf.names[item.subs[0].id].name)}</b></a> <a class="q" href="${esc(questionUrl(shelf.slug))}">GenRank.com 질문</a></p>`).join('')}</li>`)
    .join('')}</ul>`;

/** 이유를 고르는 줄. 첫 화면에서는 누른 자리에서 매대를 바꾸고, 스크립트가 없으면 그 품목 페이지로 간다. */
const whyList = (places, base, current) =>
  `<section class="why"><h2>왜 사려던 건가요?</h2><ul>${places
    .map(({ shelf, item }) => `<li><a href="${href(base, item.path)}"${shelf.slug === current ? ' aria-current="true"' : ''}>${esc(shelf.label)}</a></li>`)
    .join('')}</ul></section>`;

function homeScene(site, { shelf, item }, ctx, hidden) {
  const choices = [...item.subs, ...item.often].slice(0, SHOWN).map((sub) => sub.short);
  return `<div class="panel"${hidden ? ' hidden' : ''}>
${shelfScene(shelf, item, { wantedShort: item.short, shop: shopFor(site.prices, goodOf(shelf.slug), shelf, item) })}
<p class="peek"><a href="${ctx.base}ask/${esc(askQuery({ shelf: shelf.slug, wanted: item.short, choices }))}#try">부탁한 사람이 받는 화면 보기</a></p>
${sourceLine(site, { href: questionUrl(shelf.slug), answers: shelf.answers })}
</div>`;
}

function homePage(site, ctx) {
  const { several, different } = site.findings.reasons;
  const rows = reasonRows(site);
  // 이유에 따라 대타가 바뀌는 품목 가운데 함께 나온 답이 가장 많은 것을 놓고, 없으면 대타가 가장 뚜렷한 품목을 놓는다.
  const strength = ({ item }) => (item.subs.length >= SHOWN ? item.subs[0].together : 0);
  const strongest = () => site.shelves.flatMap((shelf) => shelf.items.map((item) => ({ shelf, item }))).reduce((best, row) => (strength(row) > strength(best) ? row : best));
  const lead = rows.find((row) => row.places.every(({ item }) => item.subs.length >= SHOWN))?.places ?? [strongest()];
  const [{ shelf, item }] = lead;
  const name = esc(shelf.names[item.id].name);
  const others = apart(rows, 3, lead.map((place) => place.shelf.slug));
  const changed = changedList(site.shelves, ctx.base, 6);
  return `<main class="home">
<h1>찾던 게 매대에 없을 때</h1>
<p class="lead">대신 살 것을 휴대폰이 야구 대타처럼 불러 줍니다. “있어”, “없어”로 답하고 부탁한 사람에게 물어보세요.</p>
<form class="find" role="search" data-find hidden><label for="q">찾던 물건이나 상표</label><input id="q" type="search" autocomplete="off" placeholder="예: ${name}"><ul class="hits" data-hits aria-live="polite"></ul></form>
<section class="saved" data-saved hidden><h2>우리 집 대타</h2><ul></ul></section>
<h2 class="missing"><a href="${href(ctx.base, item.path)}">${name}</a> 없을 때</h2>
${lead.length > 1 ? whyList(lead, ctx.base, shelf.slug) : `<p class="where"><a href="${href(ctx.base, shelf.path)}">${esc(shelf.label)}</a> 매대</p>`}
${lead.map((place, i) => homeScene(site, place, ctx, i > 0)).join('\n')}
${lead.some((place) => shopFor(site.prices, goodOf(place.shelf.slug), place.shelf, place.item)) ? placeList(site.prices) : ''}
${site.marts?.different.length ? martSection(site, ctx, shelf.slug) : ''}
${others.length ? `<section class="changed"><h2>같은 물건도 사려던 이유가 바뀌면 대타가 바뀝니다</h2><p class="lead">생수나 아이스크림처럼 같은 종류를 이유만 다르게 물은 매대끼리 견줬을 때, 두 곳 이상에 나온 품목 ${several}개 가운데 ${different.length}개는 첫 대타가 바뀌었습니다.</p>${reasonList(others, ctx.base)}<p class="more"><a href="${ctx.base}findings/">집계 결과 모두 보기</a></p>${sourceLine(site, { href: categoryUrl(others[0].places[0].shelf.category.key) })}</section>` : ''}
${changed.total ? `<section class="changed"><h2>이번 주에 첫 대타가 바뀐 품목 ${changed.total}개</h2><p class="lead">지난주까지의 첫 대타 → 이번 주의 첫 대타</p><ul>${changed.html}</ul>${sourceLine(site, { href: categoryUrl(shelf.category.key) })}</section>` : ''}
<section id="shelves"><h2>매대 전체</h2>${[...Map.groupBy(site.shelves, (each) => each.category.key)]
    .map(([key, list]) => `<h3><a href="${href(ctx.base, categoryPath(key))}">${esc(list[0].category.name)}</a></h3>${aisle(list, ctx.base)}`)
    .join('')}</section>
</main>`;
}

/** AI 답에 가장 많이 나온 상표와 마트에서 값이 가장 많이 조사된 상표를 나란히 놓는다. */
function martRows(site, list, base) {
  return `<ul class="marts">${list
    .map(({ slug, rows }) => {
      const shelf = site.bySlug.get(slug);
      const [said] = rows;
      const common = rows.reduce((best, row) => (row.stores > best.stores ? row : best));
      const line = (row) => `<tr><th scope="row"><a href="${href(base, shelf.items.find((item) => item.id === row.id).path)}">${esc(row.name)}</a></th><td>${row.answers}편</td><td>${row.stores}곳<i style="--n:${(row.stores / site.marts.marts).toFixed(3)}"></i></td></tr>`;
      return `<li><table><caption>${esc(shelf.label)} <a class="q" href="${esc(questionUrl(slug))}">GenRank.com 질문</a></caption><thead><tr><th scope="col">상표</th><th scope="col">AI 답</th><th scope="col">값이 조사된 매장</th></tr></thead><tbody>${line(said)}${line(common)}</tbody></table></li>`;
    })
    .join('')}</ul>`;
}

const martLead = ({ marts, compared, different }) => `한국소비자원이 대형마트와 슈퍼 ${marts}곳에서 값을 조사한 상표끼리 매대 ${compared.length}개에서 견줬습니다. ${different.length}개 매대에서는 AI 답에 더 많이 나온 상표가 오히려 적은 매장에서 조사됐습니다.`;
const martNote = `매장 수가 ${CLEARLY}곳 넘게 차이 날 때만 셌습니다. 조사되지 않은 상품도 매장에서 팔 수 있습니다.`;

/** 첫 화면에는 물건이 겹치지 않게 셋만 놓는다. 위의 매대와 같은 물건이 먼저이고, 그다음은 차이가 큰 순서다. */
function leadMarts(site, slug) {
  const firsts = [...Map.groupBy(site.marts.different, (each) => goodOf(each.slug)).values()].map(([first]) => first);
  const same = (each) => goodOf(each.slug) === goodOf(slug);
  return [...firsts.filter(same), ...firsts.filter((each) => !same(each))].slice(0, 3);
}

function martSection(site, ctx, slug) {
  const list = leadMarts(site, slug);
  return `<section class="changed"><h2>AI가 많이 말한 상표, 마트에도 많을까</h2><p class="lead">${martLead(site.marts)}</p>${martRows(site, list, ctx.base)}<p class="more"><a href="${ctx.base}findings/#marts">매대 ${site.marts.different.length}개 모두 보기</a></p>${sourceLine(site, { href: questionUrl(list[0].slug) })}${priceSource(site.prices)}</section>`;
}

const aisle = (shelves, base) => `<ul class="aisle">${shelves.map((shelf) => `<li><a href="${href(base, shelf.path)}">${esc(shelf.label)}</a></li>`).join('')}</ul>`;

function categoryPage(site, category, ctx) {
  const shelves = site.shelves.filter((shelf) => shelf.category.key === category.key);
  const reasons = reasonRows(site).filter((row) => row.places.some(({ shelf }) => shelf.category.key === category.key));
  const changed = changedList(shelves, ctx.base, 10);
  const source = sourceLine(site, { href: categoryUrl(category.key) });
  return `<main>
<p class="where"><a href="${ctx.base}#shelves">매대 전체</a></p>
<h1>${esc(category.name)}</h1>
<p class="lead">품절일 때 대신 살 것을 매대 ${shelves.length}개에서 찾습니다.</p>
${aisle(shelves, ctx.base)}
${source}
${reasons.length ? `<section class="changed"><h2>사려던 이유에 따라 대타가 바뀌는 품목</h2>${reasonList(reasons.slice(0, 6), ctx.base)}${source}</section>` : ''}
${changed.total ? `<section class="changed"><h2>이번 주에 첫 대타가 바뀐 품목 ${changed.total}개</h2><p class="lead">지난주까지의 첫 대타 → 이번 주의 첫 대타</p><ul>${changed.html}</ul>${source}</section>` : ''}
</main>`;
}

function shelfPage(site, shelf, ctx) {
  return `<main>
<p class="where"><a href="${ctx.base}#shelves">매대 전체</a> / <a href="${href(ctx.base, categoryPath(shelf.category.key))}">${esc(shelf.category.name)}</a></p>
<h1>${esc(shelf.label)}</h1>
<p class="lead">찾던 물건을 누르세요.</p>
<ul class="names">${shelf.items
    .map((item) => `<li><a href="${href(ctx.base, item.path)}"><b>${esc(shelf.names[item.id].name)}</b><span>${item.subs.length ? `대타 ${item.subs.length}개` : '함께 나온 품목 없음'}</span></a></li>`)
    .join('')}</ul>
${sourceLine(site, { href: questionUrl(shelf.slug), answers: shelf.answers })}
</main>`;
}

function itemPage(site, shelf, item, ctx) {
  const name = shelf.names[item.id].name;
  const places = site.shelves.flatMap((other) => (goodOf(other.slug) === goodOf(shelf.slug) ? other.items : []).filter((each) => each.id === item.id).map((each) => ({ shelf: other, item: each })));
  const why = places.length > 1 ? whyList(places.toSorted((x, y) => (y.shelf === shelf) - (x.shelf === shelf)), ctx.base, shelf.slug) : '';
  const shop = shopFor(site.prices, goodOf(shelf.slug), shelf, item);
  const before = item.previousFirst
    ? `<p class="before">지난주까지의 첫 대타: ${esc(shelf.names[item.previousFirst].name)}</p>`
    : '';
  return `<main>
<p class="where"><a href="${href(ctx.base, shelf.path)}">${esc(shelf.label)}</a> 매대</p>
<h1 class="missing">${esc(name)} 없을 때</h1>
${why}
${shelfScene(shelf, item, { wantedShort: item.short, shop })}
${before}
${sourceLine(site, { href: questionUrl(shelf.slug), answers: shelf.answers })}
${shop ? placeList(site.prices) : ''}
<section class="proof"><h2>AI에게 한 질문</h2><p><q>${esc(shelf.text)}</q></p><p>${esc(name)}: 답 ${item.answers}편에 나왔습니다. <a href="${esc(entityUrl(shelf.names[item.id].slug))}">GenRank.com에서 보기</a></p>${item.subs.length ? `<ul>${item.subs.map((sub) => `<li>${esc(shelf.names[sub.id].name)}: 답 ${sub.own}편에 나왔고, 그중 ${sub.together}편에 ${esc(name)}도 나왔습니다. <a href="${esc(entityUrl(shelf.names[sub.id].slug))}">GenRank.com에서 보기</a></li>`).join('')}</ul>` : ''}</section>
</main>`;
}

function findingsPage(site, ctx) {
  const { top, reasons, alone, items } = site.findings;
  const shelfOf = (slug) => site.bySlug.get(slug);
  const nameIn = (slug, id) => esc(shelfOf(slug).names[id].name);
  const pathIn = (slug, id) => href(ctx.base, shelfOf(slug).items.find((item) => item.id === id).path);
  const link = (slug) => `<a href="${esc(questionUrl(slug))}">GenRank.com 질문</a>`;
  const source = sourceLine(site, { href: categoryUrl(site.shelves[0].category.key) });
  return `<main class="findings">
<h1>매대 ${site.shelves.length}개 집계 결과</h1>
${site.marts ? `<section id="marts"><h2>AI가 많이 말한 상표, 마트에도 많을까</h2><p class="big">${martLead(site.marts)}</p><p>${martNote}</p>${martRows(site, site.marts.different, ctx.base)}${source}${priceSource(site.prices)}</section>` : ''}
<section class="changed"><h2>같은 품목도 사려던 이유가 바뀌면 대타가 바뀔까</h2>
<p class="big">생수나 아이스크림처럼 같은 종류를 이유만 다르게 물은 매대끼리 견줬을 때, 두 곳 이상에 나온 품목 ${reasons.several}개 가운데 ${reasons.different.length}개는 첫 대타가 바뀌었습니다.</p>
${reasonList(reasonRows(site).slice(0, 12), ctx.base)}${source}</section>
<section><h2>답에 가장 많이 나온 품목의 첫 대타는 두 번째로 많이 나온 품목일까</h2>
<p class="big">${top.decided}개 매대 가운데 ${top.notRunnerUp.length}개에서 아니었습니다.</p>
<ul>${top.notRunnerUp.slice(0, 12).map((row) => `<li><a href="${pathIn(row.shelf, row.wanted)}">${nameIn(row.shelf, row.wanted)}</a>의 첫 대타는 ${nameIn(row.shelf, row.sub)}. 두 번째로 많이 나온 품목은 ${nameIn(row.shelf, row.runnerUp)}. ${link(row.shelf)}</li>`).join('')}</ul>
${top.undecided ? `<p>${top.undecided}개 매대는 대타를 정할 만큼 답이 모이지 않아 뺐습니다.</p>` : ''}<p>종류가 달라 대신할 수 없는 품목은 순서에서 뺐습니다.</p>${source}</section>
<section><h2>함께 나온 대타가 없는 품목</h2>
<p class="big">품목 ${items}개 가운데 ${alone.length}개는 대타로 올릴 만큼 같은 답에 자주 나온 품목이 없습니다.</p>
<ul>${alone.slice(0, 12).map((row) => `<li><a href="${pathIn(row.shelf, row.wanted)}">${nameIn(row.shelf, row.wanted)}</a>: 답 ${row.answers}편. ${link(row.shelf)}</li>`).join('')}</ul>${source}</section>
<section id="how"><h2>세는 방법</h2><ul>
<li>질문 하나를 매대 하나로 봅니다. GenRank.com이 ${site.window.weeks}주 동안 여러 AI 서비스에 그 질문을 해서 받은 답 가운데 두 품목이 함께 나온 답을 셉니다.</li>
<li>함께 나온 답이 ${MIN_TOGETHER}편 이상인 품목만 대타로 올립니다.</li>
<li>순서는 (함께 나온 답) ÷ (대타 후보가 나온 답 + ${SMOOTHING})가 큰 순입니다. 어디에나 나오는 품목이 늘 첫 대타가 되는 것을 막습니다.</li>
<li>대타가 두 개가 안 되면 같은 매대에서 답에 많이 나온 품목으로 채우고, 이름표에 “이 매대에서 나온 답”이라고 적습니다.</li>
<li>가게와 회사 이름, 원산지만 적힌 이름, 온라인이나 외국에서만 파는 품목은 뺍니다. “컵누들”과 “컵누들 매콤한맛”처럼 한쪽 이름이 다른 쪽에 들어 있으면 서로의 대타로 올리지 않습니다.</li>
<li>양조간장과 국간장처럼 서로 대신할 수 없는 종류는 대타로 잇지 않습니다. “열라면”과 “오뚜기 열라면”처럼 표기만 다른 이름은 합쳐 셉니다.</li>
<li>GenRank.com 순위와 점수는 이 순서에 쓰지 않습니다.</li></ul></section>
</main>`;
}

const linkPage = (site, id, waiting) => `<main class="link"><div id="${id}" aria-live="polite"><p class="lead" data-wait>${waiting}</p></div><noscript><p>화면이 열리지 않으면 메시지에 적힌 품목을 보고 답장해 주세요.</p></noscript>${sourceLine(site, { href: categoryUrl(site.shelves[0].category.key) })}</main>`;

/** 스냅샷 하나로 모든 페이지를 만든다. 같은 자료면 언제 만들어도 결과가 같다. */
export function renderSite(snapshot, { base = '/', origin = 'http://localhost:4173', images = [], prices = null } = {}) {
  const errors = validateSnapshot(snapshot);
  if (errors.length) throw new Error(errors.join('\n'));
  const site = prepare(snapshot, prices);
  const ctx = { base, origin };
  const imageFor = (name) => {
    const card = cards(snapshot).find((each) => each.name === name && images.includes(name)) ?? HOME_CARD;
    return { name: card.name, alt: `${card.title}. ${card.line}` };
  };
  const files = new Map();
  const listed = [];
  const add = (target, { title, description, body, page, image = page, list = true }) => {
    files.set(`${target}index.html`, layout({ ...ctx, path: encodeURI(target), title, description, body, page, image: imageFor(image), kind: site.kind, listed: list }));
    if (list) listed.push(target);
  };

  add('', {
    title: `${SITE_NAME}: 찾던 게 매대에 없을 때`,
    description: '마트에서 부탁받은 물건이 없을 때, AI 답에 함께 나온 품목을 휴대폰이 야구 대타처럼 부릅니다. “있어”, “없어”로 답하고 부탁한 사람에게 묻습니다.',
    body: homePage(site, ctx),
    page: 'home',
  });
  for (const category of categoriesOf(site.shelves)) {
    const labels = site.shelves.filter((shelf) => shelf.category.key === category.key).map((shelf) => shelf.label);
    add(categoryPath(category.key), {
      title: `${category.name} 품절일 때 대신 살 것 | ${SITE_NAME}`,
      description: `${category.name} 매대 ${labels.length}개: ${labels.join(', ')}. 찾던 품목이 없을 때 대신 살 것을 봅니다.`,
      body: categoryPage(site, category, ctx),
      page: 'category',
      image: `c-${category.key}`,
    });
  }
  for (const shelf of site.shelves) {
    add(shelf.path, {
      title: `${shelf.label} 품절일 때 대신 살 것 | ${SITE_NAME}`,
      description: `${shelf.label} 매대의 품목 ${shelf.items.length}개와 대타. AI 답 ${shelf.answers}편에서 함께 나온 품목을 셌습니다.`,
      body: shelfPage(site, shelf, ctx),
      page: 'shelf',
      image: shelf.slug,
    });
    for (const item of shelf.items) {
      const name = shelf.names[item.id].name;
      const subs = item.subs.slice(0, 2).map((sub) => shelf.names[sub.id].name);
      add(item.path, {
        title: `${name} 없을 때 대신 살 것 | ${shelf.label}`,
        description: subs.length
          ? `${name} 품절이면 ${subs.join(', ')}. ${koreanDate(site.window.to)} 주까지 AI 답 ${shelf.answers}편을 센 결과입니다.`
          : `${name}: 함께 나온 품목이 적어 ${item.often.map((sub) => shelf.names[sub.id].name).join(', ')}처럼 이 매대에서 많이 나온 품목을 보여 줍니다.`,
        body: itemPage(site, shelf, item, ctx),
        page: 'item',
        image: shelf.slug,
      });
    }
  }
  add('findings/', {
    title: `매대 ${site.shelves.length}개 집계 결과 | ${SITE_NAME}`,
    description: 'AI가 많이 말한 상표가 마트에도 많을까, 사려던 이유가 바뀌면 대타도 바뀔까. AI 답과 마트 가격 조사를 매대마다 셌습니다.',
    body: findingsPage(site, ctx),
    page: 'findings',
  });
  add('ask/', { title: `뭐 살까? | ${SITE_NAME}`, description: '매대에 있는 것 가운데 하나를 골라 답장하세요.', body: linkPage(site, 'ask', '매대에 있는 후보를 불러오는 중입니다.'), page: 'ask', list: false });
  add('reply/', { title: `답이 왔습니다 | ${SITE_NAME}`, description: '부탁한 사람이 고른 물건입니다.', body: linkPage(site, 'reply', '답을 불러오는 중입니다.'), page: 'reply', list: false });
  files.set('404.html', layout({ ...ctx, path: '404.html', title: `없는 주소 | ${SITE_NAME}`, description: '이 주소에는 매대가 없습니다. 매대 전체에서 찾던 물건을 골라 주세요.', page: 'missing', image: imageFor('home'), kind: site.kind, listed: false, body: `<main><h1>이 주소에는 매대가 없습니다</h1><p class="lead">주소가 잘못됐거나, 새 측정에서 빠진 품목입니다.</p><p><a class="button" href="${base}#shelves">매대 전체에서 찾기</a></p>${sourceLine(site, { href: categoryUrl(site.shelves[0].category.key) })}</main>` }));
  files.set('names.json', JSON.stringify(browserIndex(site)));
  files.set('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${origin}${base}sitemap.xml\n`);
  files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${listed.map((target) => `<url><loc>${esc(origin + base + encodeURI(target))}</loc><lastmod>${site.window.to}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  return files;
}

export async function writeSite(files, out) {
  await rm(out, { recursive: true, force: true });
  for (const [name, content] of files) {
    const file = path.join(out, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  const root = new URL('..', import.meta.url).pathname;
  await cp(path.join(root, 'web'), out, { recursive: true });
  await cp(path.join(root, 'src/share.mjs'), path.join(out, 'share.mjs'));
  await cp(path.join(root, 'src/packs.mjs'), path.join(out, 'packs.mjs'));
  await cp(path.join(root, 'src/hear.mjs'), path.join(out, 'hear.mjs'));
}
