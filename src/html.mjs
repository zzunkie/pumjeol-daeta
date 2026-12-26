import { ATTRIBUTION, SHOWN, SITE_NAME } from './config.mjs';
import { packSvg } from './packs.mjs';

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
<link rel="stylesheet" href="${base}style.css">
<script type="module" src="${base}app.js"></script>
</head>
<body data-base="${base}" data-page="${page}">
${kind === 'sample' ? '<p class="sample">견본 자료입니다. 이름과 숫자는 시험용으로 지어냈습니다.</p>\n' : ''}<header class="top"><a class="logo" href="${base}">${SITE_NAME}</a><nav><a href="${base}#shelves">매대 전체</a><a href="${base}findings/">집계 결과</a></nav></header>
${body}
<footer><p>대타 순서는 품절 대타가 GenRank.com의 AI 답을 세어 정했습니다. GenRank.com의 순위나 판매·품질 순위가 아닙니다.</p><p><a href="${base}findings/#how">세는 방법</a></p></footer>
</body>
</html>
`;
}

/** 자료를 보여 주는 곳마다 붙이는 출처 줄. 링크가 문구 전체를 감싼다. */
export function sourceLine(snapshot, { href, answers }) {
  const { from, to, weeks } = snapshot.window;
  return `<p class="source"><a href="${esc(href)}">${ATTRIBUTION}</a> · 측정 주 <time datetime="${to}">${koreanDate(to)}</time>(${koreanDate(from)}부터 ${weeks}주)${answers ? ` · AI 답 ${answers}편` : ''}</p>`;
}

function facing(shelf, sub, order) {
  const info = shelf.names[sub.id];
  return `<li class="facing"><button type="button" class="pack" aria-pressed="false" aria-label="${esc(info.name)} 매대에 있음" data-id="${esc(sub.short)}" data-name="${esc(info.name)}">${packSvg(shelf.category.pack, order)}<span class="label">${esc(info.name)}</span></button><p class="tag"><b>${esc(info.name)}</b><span>${sub.often ? `이 매대에서 나온 답 ${sub.own}편` : `함께 나온 답 ${sub.together}편`}</span>${info.soldAt ? `<span>${esc(info.soldAt)}에서 팝니다</span>` : ''}</p></li>`;
}

const gap = (name) =>
  `<li class="facing gap"><div class="hole" aria-hidden="true"></div><p class="tag out"><b>${esc(name)}</b><span>품절</span></p></li>`;

/** 빈자리를 가운데 두고 대타가 양옆에 놓인 매대 */
export function shelfScene(shelf, item, { wantedShort }) {
  const name = shelf.names[item.id].name;
  const offered = [...item.subs, ...item.often];
  const [left, right] = offered.slice(0, SHOWN);
  const more = offered.slice(SHOWN);
  const first = [left && facing(shelf, left, 0), gap(name), right && facing(shelf, right, 1)].filter(Boolean);
  const row = (cells, extra = '') => `<ul class="row n${cells.length}${extra}">${cells.join('')}</ul>`;
  return `<section class="scene" data-shelf="${esc(shelf.slug)}" data-wanted="${esc(wantedShort)}" data-wanted-name="${esc(name)}" aria-label="${esc(name)} 대신 살 것">
<p class="hint" role="status">매대에 남아 있는 것을 골라 물어보세요.</p>
${row(first)}
${item.often.length ? `<p class="under fill">${item.subs.length ? '한 자리는' : '두 자리는'} 이 매대에서 답에 많이 나온 품목으로 채웠습니다.</p>` : ''}${more.length ? `<p class="under">이 둘도 없으면</p>\n${row(more.map((sub, i) => facing(shelf, sub, SHOWN + i)), ' low')}` : ''}
<div class="do"><button type="button" class="send" data-send>없다고 알리기</button><p class="copied" hidden></p></div>
</section>`;
}
