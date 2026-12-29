import { ATTRIBUTION, SHOWN, SITE_NAME } from './config.mjs';
import { packSvg } from './packs.mjs';
import { allMarts, brandFor, inMarts } from './prices.mjs';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);

const GENRANK = 'https://www.genrank.com/ko-kr';
export const questionUrl = (slug) => `${GENRANK}/q/${encodeURIComponent(slug)}`;
export const entityUrl = (slug) => `${GENRANK}/e/${encodeURIComponent(slug)}`;
export const categoryUrl = (key) => `${GENRANK}/c/${encodeURIComponent(key)}`;

export function koreanDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return `${year}년 ${month}월 ${day}일`;
}

export function layout({ base, origin, path, title, description, body, kind, page, image, listed = true }) {
  const canonical = `${origin}${base}${path}`;
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(`${origin}${base}og/${image.name}.png`)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(image.alt)}">
<meta name="twitter:card" content="summary_large_image">
${listed ? `<link rel="canonical" href="${esc(canonical)}">\n` : ''}<meta name="theme-color" content="#ffd400">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath fill='%23ffd400' d='M0 0h32v32H0z'/%3E%3Cpath fill='none' stroke='%2314181b' stroke-width='3' stroke-dasharray='4 3' d='M9 6h14v20H9z'/%3E%3C/svg%3E">
<link rel="manifest" href="${base}manifest.webmanifest">
<link rel="apple-touch-icon" href="${base}icon-192.png">
<link rel="preload" href="${base}fonts/board.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${base}fonts/fonts.css">
<link rel="stylesheet" href="${base}style.css">
<script type="module" src="${base}app.js"></script>
</head>
<body data-base="${base}" data-page="${page}">
${kind === 'sample' ? '<p class="sample">견본 자료입니다. 이름과 숫자는 시험용으로 지어냈습니다.</p>\n' : ''}<header class="top"><a class="logo" href="${base}">${SITE_NAME}</a><nav><a href="${base}list/">명단 보내기</a><a href="${base}#shelves">매대 전체</a><a href="${base}findings/">집계 결과</a></nav></header>
<p class="offline" role="status" data-offline hidden></p>
${body}
<footer><p>대타 순서는 「품절 대타」가 GenRank.com의 AI 답을 세어 정했습니다. GenRank.com의 순위나 판매·품질 순위가 아닙니다.</p><p><a href="${base}findings/#how">세는 방법</a></p></footer>
</body>
</html>
`;
}

/** 자료를 보여 주는 곳마다 붙이는 출처 줄. 링크가 문구 전체를 감싼다. */
export function sourceLine(snapshot, { href, answers }) {
  const { from, to, weeks } = snapshot.window;
  return `<p class="source"><a href="${esc(href)}">${ATTRIBUTION}</a> · 측정 주 <time datetime="${to}">${koreanDate(to)}</time>(${koreanDate(from)}부터 ${weeks}주)${answers ? ` · AI 답 ${answers}편` : ''}</p>`;
}

export const won = (price) => `${price.toLocaleString('ko-KR')}원`;

/** 고른 매장의 값 한 줄. 매장을 바꾸면 브라우저가 data-at을 읽어 바꿔 적는다. */
const priceLine = (brand, place) =>
  brand ? `<span class="price" data-at="${esc(JSON.stringify(Object.fromEntries(Object.entries(brand.at).map(([name, { price }]) => [name, price]))))}">${esc(brand.at[place] ? `${place} ${won(brand.at[place].price)}` : '')}</span>` : '';

function facing(shelf, sub, order, shop) {
  const info = shelf.names[sub.id];
  const count = sub.marts ? `AI 답 ${shelf.answers}편 중 ${sub.own}편` : sub.often ? `이 매대에서 나온 답 ${sub.own}편` : `함께 나온 답 ${sub.together}편`;
  const brand = shop?.brandOf(info.name);
  const spread = sub.marts ? sub : brand && { marts: shop.marts, stores: shop.storesOf(brand) };
  return `<li class="facing"><button type="button" class="pack" aria-pressed="false" aria-label="${esc(info.name)} 매대에 있음" data-id="${esc(sub.short)}" data-name="${esc(info.name)}">${packSvg(shelf.category.pack, order)}<span class="label" style="--fit:${Math.max(...info.name.split(' ').map((word) => word.length))}">${esc(info.name)}</span></button><div class="tag"><p class="rail"><b>${esc(info.name)}</b>${priceLine(brand, shop?.place)}</p><div class="count"><a href="${esc(questionUrl(shelf.slug))}">${count}<small>GenRank.com</small></a>${spread?.stores ? `<span class="common">마트 ${spread.marts}곳 중 ${spread.stores}곳</span>` : ''}${info.soldAt ? `<span>${esc(info.soldAt)}에서 팝니다</span>` : ''}</div></div></li>`;
}

const gap = (name) =>
  `<li class="facing gap"><div class="hole" aria-hidden="true"></div><div class="tag out"><p class="rail"><b>${esc(name)}</b><span>품절</span></p></div></li>`;

/** 이 품목의 대타 가운데 값이 조사된 것이 있을 때만 매장 이야기를 한다. */
export function shopFor(prices, group, shelf, item) {
  const brandOf = (name) => brandFor(prices, group, name);
  const offered = offeredFor(item);
  if (!prices || !offered.some((sub) => brandOf(shelf.names[sub.id].name))) return null;
  return { brandOf, place: prices.places[0].name, marts: allMarts(prices), storesOf: (brand) => inMarts(prices, brand) };
}

/** 부르는 차례. AI 답에서 고른 대타 다음에 마트에 흔한 상품이 온다. */
export const offeredFor = (item) => [...item.subs, ...item.often, ...(item.common ?? [])];

/** 어디서 장 보는지 고르는 줄. 고른 곳은 이 휴대폰에 남는다. */
export const placeList = (prices) =>
  `<section class="at" data-places><h2 id="at">어디서 장 보나요?</h2><ul aria-labelledby="at">${prices.places
    .map(({ name }, i) => `<li><button type="button" data-place="${esc(name)}" aria-pressed="${i === 0}">${esc(name)}</button></li>`)
    .join('')}</ul><p class="where">고르면 이름표에 값이 나옵니다. 조사된 값이 없으면 비워 둡니다. “마트 ${allMarts(prices)}곳 중”은 대형마트와 슈퍼 가운데 그 상품의 값이 조사된 곳을 센 것입니다.</p>${priceSource(prices)}</section>`;

export const priceSource = (prices) =>
  `<p class="source">값: <a href="https://www.data.go.kr/data/15083256/fileData.do">한국소비자원 생필품 가격 정보</a> · <time datetime="${prices.date}">${koreanDate(prices.date)}</time> 조사</p>`;

/** 빈자리를 가운데 두고 대타가 양옆에 놓인 매대. 위의 검은 판은 부를 차례를 적은 전광판이다. */
export function shelfScene(shelf, item, { wantedShort, shop, week }) {
  const name = shelf.names[item.id].name;
  const offered = [...item.subs, ...item.often];
  const [left, right] = offered.slice(0, SHOWN);
  const more = offered.slice(SHOWN);
  const common = item.common ?? [];
  const first = [left && facing(shelf, left, 0, shop), gap(name), right && facing(shelf, right, 1, shop)].filter(Boolean);
  const row = (cells, extra = '') => `<ul class="row n${cells.length}${extra}">${cells.join('')}</ul>`;
  return `<section class="scene" data-shelf="${esc(shelf.slug)}" data-wanted="${esc(wantedShort)}" data-wanted-name="${esc(name)}" aria-label="${esc(name)} 대신 살 것">
<div class="board"><p class="for">${esc(name)} 대신 <span class="week">측정 주 <time datetime="${week}">${koreanDate(week).replace(/^\d+년 /, '')}</time></span><small><a href="${esc(questionUrl(shelf.slug))}">GenRank.com</a> AI 답에 ${item.subs.length ? '유독 자주 함께 나온 순' : '많이 나온 품목'}</small></p><ol>${offered.map((sub) => `<li><span>${esc(shelf.names[sub.id].name)}</span>${sub.often ? '' : ` <small>${sub.together}편</small>`}</li>`).join('')}</ol><button type="button" class="call" data-call>대타 부르기</button></div>
<p class="hint" role="status">말하기 어려우면 아래에서 매대에 있는 것을 누르세요.</p>
${row(first)}
${item.often.length ? `<p class="under fill">${item.subs.length ? '한 자리는' : '두 자리는'} 이 매대에서 답에 많이 나온 품목으로 채웠습니다.</p>` : ''}${more.length ? `<p class="under">이 둘도 없으면</p>\n${row(more.map((sub, i) => facing(shelf, sub, SHOWN + i, shop)), ' low')}` : ''}${common.length ? `<p class="under">다 없으면 마트에 흔한 것</p>\n${row(common.map((sub, i) => facing(shelf, sub, offered.length + i, shop)), ' low')}` : ''}
<div class="do"><button type="button" class="send" data-send>대타도 없다고 알리기</button><p class="copied" hidden></p></div>
</section>`;
}
