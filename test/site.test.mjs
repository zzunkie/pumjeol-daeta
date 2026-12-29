import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleShelves } from '../mock/shelves.mjs';
import { esc } from '../src/html.mjs';
import { goodOf } from '../src/names.mjs';
import { parseAsk, parseList, listQuery } from '../src/share.mjs';
import { renderSite, shortIds } from '../src/site.mjs';
import { buildSnapshot } from '../src/snapshot.mjs';

const { week, shelves } = await sampleShelves();
const snapshot = buildSnapshot({ week, shelves, kind: 'sample' });
const files = renderSite(snapshot, { base: '/daeta/', origin: 'https://example.github.io' });
const pages = [...files].filter(([name]) => name.endsWith('.html'));
const dataPages = pages.filter(([name]) => !/^(ask|reply|404|offline)/.test(name));
const text = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '');

test('첫 HTML에 찾던 이름, 이유, 대타, 함께 나온 편수가 들어 있다', () => {
  const html = files.get('index.html');
  const body = text(html);
  const scenes = [...html.matchAll(/data-shelf="([^"]+)" data-wanted="[^"]+" data-wanted-name="([^"]+)"/g)];
  assert.ok(scenes.length >= 2 && new Set(scenes.map((scene) => scene[2])).size === 1);
  assert.equal(html.match(/<div class="panel" hidden>/g).length, scenes.length - 1);
  const firsts = scenes.map(([, slug, name]) => {
    const shelf = snapshot.shelves.find((each) => each.slug === slug);
    const item = shelf.items.find((each) => shelf.names[each.id].name === name);
    assert.ok(body.includes(shelf.label));
    for (const sub of item.subs) assert.ok(body.includes(shelf.names[sub.id].name));
    return item.subs[0].id;
  });
  assert.ok(new Set(firsts).size > 1);
  assert.match(body, /함께 나온 답 \d+편/);
  const tabs = [...html.matchAll(/<li><a [^>]*>([^<]+)<small>첫 대타 ([^<]+)<\/small><\/a><\/li>/g)];
  assert.equal(tabs.length, scenes.length);
  for (const [, label, first] of tabs) {
    const { slug } = snapshot.shelves.find((each) => each.label === label);
    assert.equal(html.match(new RegExp(`data-shelf="${slug}"[\\s\\S]*?<ol><li><span>([^<]+)`))[1], first);
  }
});
test('첫 화면에서 받는 사람 화면으로 가는 링크가 그대로 열린다', () => {
  const index = JSON.parse(files.get('names.json'));
  const links = [...files.get('index.html').matchAll(/href="\/daeta\/ask\/(\?[^"#]+)#try"/g)].map((match) => match[1].replaceAll('&amp;', '&'));
  assert.ok(links.length >= 2);
  for (const link of links) assert.equal(parseAsk(link, index).choices.length, 2);
});
test('이유에 따라 대타가 바뀌는 품목이 없어도 첫 화면을 만든다', () => {
  const plain = structuredClone(snapshot);
  plain.findings.reasons.different = [];
  const html = renderSite(plain).get('index.html');
  assert.equal(html.match(/class="scene"/g).length, 1);
  assert.doesNotMatch(html, /왜 사려던 건가요/);
});
test('분야마다 주소가 있고 그 분야의 매대로 이어진다', () => {
  for (const { slug, category } of snapshot.shelves) assert.ok(files.get(`c/${category.key}/index.html`).includes(`href="/daeta/s/${slug}/"`));
});
test('물어보기, 답장, 없는 주소까지 모든 페이지에 출처와 측정 주가 있다', () => {
  for (const [name, html] of pages) {
    assert.match(html, /출처: GenRank\.com<\/a>/, name);
    assert.match(text(html), /측정 주 2026년 12월 20일/, name);
  }
});
test('출처 링크는 GenRank.com의 첫 화면이 아니라 질문이나 분야 페이지로 간다', () => {
  for (const [name, html] of pages) {
    const links = [...html.matchAll(/<a href="([^"]+)">출처: GenRank\.com<\/a>/g)].map((match) => match[1]);
    assert.ok(links.length && links.every((link) => /^https:\/\/www\.genrank\.com\/ko-kr\/(q|c)\/[^/]+$/.test(link)), name);
  }
});
test('모든 페이지에 미리보기 그림이 있고, 그려 둔 매대는 자기 그림을 쓴다', () => {
  const [first, second] = snapshot.shelves;
  const made = renderSite(snapshot, { base: '/daeta/', origin: 'https://example.github.io', images: ['home', 'ask', first.slug] });
  const imageOf = (name) => made.get(name).match(/<meta property="og:image" content="https:\/\/example\.github\.io\/daeta\/og\/(.*?)\.png">/)?.[1];
  for (const [name] of pages) assert.ok(imageOf(name), name);
  assert.equal(imageOf(`s/${first.slug}/index.html`), first.slug);
  assert.equal(imageOf(`s/${second.slug}/index.html`), 'home');
  assert.equal(imageOf('ask/index.html'), 'ask');
});
test('페이지마다 제목과 설명이 다르다', () => {
  const titles = pages.map(([, html]) => html.match(/<title>(.*?)<\/title>/)[1]);
  assert.equal(new Set(titles).size, titles.length);
  assert.ok(pages.every(([, html]) => /<meta name="description" content="[^"]{10,}">/.test(html)));
});
test('검색을 막는 표시가 없고, 사이트맵의 주소가 모두 열린다', () => {
  assert.ok(pages.every(([, html]) => !/noindex/i.test(html)));
  assert.doesNotMatch(files.get('robots.txt'), /Disallow: \//);
  const locations = [...files.get('sitemap.xml').matchAll(/<loc>https:\/\/example\.github\.io\/daeta\/(.*?)<\/loc>/g)].map((match) => decodeURI(match[1]));
  assert.equal(locations.length, dataPages.length);
  assert.ok(locations.every((location) => files.has(`${location}index.html`)));
});
test('사이트 안의 모든 링크가 있는 페이지로 간다', () => {
  for (const [name, html] of pages) {
    for (const [, link] of html.matchAll(/href="(\/daeta\/[^"#?]*)/g)) {
      const target = decodeURI(link).replace('/daeta/', '');
      assert.ok(/^(style\.css|fonts\/|icon-|manifest\.webmanifest$)/.test(target) || files.has(`${target}index.html`), `${name} → ${target}`);
    }
  }
});
test('견본 자료로 만든 페이지에는 모두 견본이라고 적힌다', () => {
  assert.ok(pages.every(([, html]) => html.includes('견본 자료입니다')));
});
test('측정한 자료로 만들면 견본 표시가 없다', () => {
  const real = renderSite({ ...structuredClone(snapshot), kind: 'measured' });
  assert.ok([...real.values()].every((html) => !html.includes('견본')));
});
test('검사를 통과하지 못한 자료로는 페이지를 만들지 않는다', () => {
  const bad = structuredClone(snapshot);
  bad.shelves[0].items[0].score = 1;
  assert.throws(() => renderSite(bad), /공개하지 않는 칸/);
});
test('이름에 든 따옴표와 & 기호를 글자로 바꾼다', () => {
  assert.equal(esc(`"A&B" <'>`), '&quot;A&amp;B&quot; &lt;&#39;&gt;');
  const odd = structuredClone(snapshot);
  odd.shelves[0].names[odd.shelves[0].items[0].id].name = 'A&B "순한" 세제';
  assert.match(renderSite(odd).get(`s/${odd.shelves[0].slug}/index.html`), /A&amp;B &quot;순한&quot; 세제/);
});
test('주소로 쓸 수 없는 slug는 짧은 id로 바꾼다', () => {
  const odd = structuredClone(snapshot);
  const item = odd.shelves[0].items[0];
  odd.shelves[0].names[item.id].slug = '../../etc';
  const names = [...renderSite(odd).keys()];
  assert.ok(names.every((name) => !name.includes('..')));
  assert.ok(names.includes(`s/${odd.shelves[0].slug}/${item.id.slice(0, 8)}/index.html`));
});
test('짧은 id가 겹치면 전체 id를 쓴다', () => {
  assert.deepEqual([...shortIds(['12345678-a', '12345678-b', '99999999-a']).values()], ['12345678-a', '12345678-b', '99999999']);
});
test('화면에 놓인 이름은 모두 물어보는 링크로 보낼 수 있다', () => {
  const index = JSON.parse(files.get('names.json'));
  for (const [name, html] of dataPages) {
    for (const scene of html.split('<section class="scene"').slice(1)) {
      const [, s, i] = scene.match(/data-shelf="([^"]+)" data-wanted="([^"]+)"/);
      const query = new URLSearchParams({ s, i });
      for (const [, id] of scene.matchAll(/data-id="([^"]+)"/g)) query.append('c', id);
      assert.ok(parseAsk(`?${query}`, index), name);
    }
  }
});
test('브라우저가 받는 목록에는 이름과 연결만 있고 편수가 없다', () => {
  const index = JSON.parse(files.get('names.json'));
  for (const shelf of Object.values(index.shelves)) assert.deepEqual(Object.keys(shelf).sort(), ['alone', 'label', 'names', 'pack', 'path', 'paths', 'prices', 'subs']);
});
test('채운 이름에는 함께 나온 답이라고 적지 않고, 물어보는 링크에는 담을 수 있다', () => {
  const lone = structuredClone(snapshot);
  const [shelf] = lone.shelves;
  const item = shelf.items[0];
  const often = shelf.items.slice(1, 3).map((each) => each.id);
  Object.assign(item, { subs: [], often });
  delete item.previousFirst;
  lone.findings.top.notRunnerUp = lone.findings.top.notRunnerUp.filter((row) => row.shelf !== shelf.slug);
  const made = renderSite(lone);
  const html = made.get(`s/${shelf.slug}/${shelf.names[item.id].slug}/index.html`);
  assert.match(html, /이 매대에서 나온 답 \d+편/);
  assert.match(html, /두 자리는 이 매대에서 답에 많이 나온 품목으로 채웠습니다/);
  assert.doesNotMatch(html, /함께 나온 답/);
  assert.match(html, /없다고 알리기/);
  const index = JSON.parse(made.get('names.json'));
  const ids = [...html.matchAll(/data-id="([^"]+)"/g)].map((match) => match[1]);
  const wanted = html.match(/data-wanted="([^"]+)"/)[1];
  assert.equal(parseAsk(`?${new URLSearchParams([['s', shelf.slug], ['i', wanted], ...ids.map((id) => ['c', id])])}`, index).choices.length, 2);
});
test('같은 자료로 두 번 만들면 모든 파일이 같다', () => {
  assert.deepEqual([...renderSite(snapshot, { base: '/daeta/', origin: 'https://example.github.io' })], [...files]);
});
test('값이 조사된 대타가 있으면 매장을 고르는 줄, 값, 조사일이 첫 HTML에 있다', () => {
  const shelf = snapshot.shelves.find((each) => each.items.some((item) => item.subs.length > 1));
  const item = shelf.items.find((each) => each.subs.length > 1);
  const second = shelf.names[item.subs[1].id].name;
  const prices = { date: '2026-11-20', places: [{ name: '이마트', kind: 'mart', stores: 3 }], brands: [{ group: goodOf(shelf.slug), names: [second], at: { 이마트: { stores: 3, good: second, price: 1480 } } }] };
  const scene = `data-shelf="${esc(shelf.slug)}"`;
  const wanted = `data-wanted-name="${esc(shelf.names[item.id].name)}"`;
  const [, html] = [...renderSite(snapshot, { prices })].find(([name, page]) => name.startsWith('s/') && page.includes(scene) && page.includes(wanted));
  assert.match(html, /data-place="이마트"/);
  assert.match(html, /이마트 1,480원/);
  assert.match(text(html), /2026년 11월 20일 조사/);
});
test('첫 HTML에 예시 명단이 있고, 그 명단이 링크로 그대로 열린다', () => {
  const html = files.get('list/index.html');
  const example = JSON.parse(html.match(/data-example="([^"]+)"/)[1].replaceAll('&quot;', '"'));
  const index = JSON.parse(files.get('names.json'));
  const { lines, lost } = parseList(listQuery(example), index);
  assert.equal(lost, 0);
  assert.equal(lines.length, example.length);
  for (const line of lines.filter((each) => each.id)) assert.ok(text(html).includes(index.shelves[line.slug].names[line.id]));
  assert.deepEqual(lines.at(-1), { words: '계란', subs: [] });
});
test('마트에 흔한 상품은 대타 뒤에 놓고, 이미 놓인 상표와 찾던 상표는 다시 놓지 않는다', () => {
  const made = structuredClone(snapshot);
  const shelf = made.shelves.find((each) => goodOf(each.slug) === '아이스크림') ?? made.shelves[0];
  shelf.slug = 'food-frozen-best-general';
  shelf.common = [{ id: 'm-together', answers: 0 }, { id: 'm-melona', answers: 1 }, { id: 'm-bravo', answers: 0 }];
  shelf.names[shelf.items[0].id].name = '메로나 미니';
  made.findings = { ...made.findings, top: { ...made.findings.top, notRunnerUp: [] }, alone: [], reasons: { several: 0, different: [] } };
  const brand = (name, stores) => ({ group: '아이스크림', names: [name], at: { 이마트: { stores, good: name, price: 900 } } });
  const prices = { date: '2026-11-20', places: [{ name: '이마트', kind: 'mart', stores: 100 }], brands: [brand('투게더', 90), brand('메로나', 80), brand('부라보콘', 40)] };
  const out = renderSite(made, { prices });
  const index = JSON.parse(out.get('names.json')).shelves[shelf.slug];
  const subsOf = (n) => index.subs[Object.keys(index.paths)[n]];
  assert.deepEqual(subsOf(0).slice(-1), ['m-together']);
  assert.deepEqual(subsOf(1).slice(-2), ['m-together', 'm-melona']);
  assert.equal(index.prices['m-together'].이마트, 900);
  assert.match(out.get('index.html'), /마트에는 흔한데 AI 답에는 드문 상품/);
});
test('전광판마다 이름 옆에 측정 주를 적는다', () => {
  for (const [path, html] of files) {
    if (typeof html !== 'string') continue;
    const boards = html.match(/<div class="board">/g)?.length ?? 0;
    const weeks = [...html.matchAll(/대신 <span class="week">측정 주 <time datetime="([^"]+)">/g)];
    assert.equal(weeks.length, boards, path);
    for (const [, date] of weeks) assert.equal(date, snapshot.window.to);
  }
});
