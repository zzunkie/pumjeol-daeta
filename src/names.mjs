import { readFileSync } from 'node:fs';
import { NAME_MAX } from './config.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../config/${name}.json`, import.meta.url), 'utf8'));
const lists = read('names');
const kinds = read('kinds');
const common = read('common');
const goods = new Map(Object.entries(read('goods')).flatMap(([good, slugs]) => slugs.map((slug) => [slug, good])));

/** 매대에서 찾는 물건. 이유만 다르게 물은 매대끼리 같은 값이 나온다. */
export const goodOf = (slug) => goods.get(slug) ?? slug;

/** 띄어쓰기, 괄호 설명, 대소문자를 걷어 낸 비교용 이름 */
export function normalizeName(name) {
  return String(name)
    .normalize('NFKC')
    .replace(/\([^)]*\)/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * 한국소비자원이 값을 조사한 상품 가운데 이 매대와 같은 종류인 것(config/common.json).
 * words가 하나라도 들어간 이름은 모두 이 상품을 말한 것으로 친다. 맛이나 크기가 다른 이름도 센다.
 */
export const commonOn = (slug) => common[slug] ?? [];
export const mentions = ({ words }, name) => words.some((word) => normalizeName(name).includes(word));

const setOf = (names) => new Set(names.map(normalizeName));
const shops = setOf(lists.shops);
const companies = setOf(lists.companies);
const onlineOnly = lists.onlineOnly.map(normalizeName);
const notSoldHere = lists.notSoldHere.map(normalizeName);
const generic = setOf(lists.generic);
const makers = lists.makers.map((name) => name.toLowerCase()).sort((x, y) => y.length - x.length);
const korean = new Map(Object.entries(lists.korean).map(([name, shown]) => [normalizeName(name), shown]));
const soldAt = Object.entries(lists.soldAt).map(([name, place]) => [normalizeName(name), place]);

/** 매대에서 집을 수 있는 이름인지. 가게, 회사, 온라인 전용 이름이면 이유를 돌려준다. */
export function notOnShelf(name) {
  const key = normalizeName(name);
  if (shops.has(key)) return 'shop';
  if (companies.has(key)) return 'company';
  if (onlineOnly.some((prefix) => key.startsWith(prefix))) return 'online';
  if (notSoldHere.some((prefix) => key.startsWith(prefix))) return 'abroad';
  if (generic.has(key)) return 'generic';
  return null;
}

/** 화면에 적는 이름. 한국에서 부르는 이름이 따로 있으면 바꾸고, 끝에 붙은 "(화장지 브랜드)" 같은 설명은 뗀다. */
export function shownName(name) {
  return korean.get(normalizeName(name)) ?? name.replace(/\s*\((?:[^)]*브랜드|(?:일반 )?제품|생수|[^)]*unspecified[^)]*)\)$/, '').replace(/^\([^)]*\)\s*/, '').replace(/ - /g, ' ').replace(/ 시리즈$/, '');
}

const squash = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** 주마다 "열라면"이나 "오뚜기 열라면"으로 표기가 바뀌어도 같은 값. 떼고 남은 말이 세 글자가 안 되면("삼양라면") 그대로 둔다. */
export function withoutMaker(name) {
  const key = squash(name);
  const maker = makers.find((each) => key.startsWith(each) && key.length >= each.length + 3);
  return maker ? key.slice(maker.length) : key;
}

/** 한 매대에서 같은 물건을 가리키는 이름을 묶는 열쇠. "오뚜기 열라면"은 그 매대에 "열라면"도 있을 때만 같은 이름으로 본다. */
export function sameNameKeys(names) {
  const keys = names.map((name) => squash(shownName(name)));
  const all = new Set(keys);
  return keys.map((key) => {
    const maker = makers.find((each) => key.startsWith(each) && all.has(key.slice(each.length)));
    return maker ? key.slice(maker.length) : key;
  });
}

/** 같은 매대에서도 서로 대신할 수 없는 종류. 간장 매대의 국간장, 캡슐 매대의 버츄오처럼 config/kinds.json에 적어 둔다. */
export function kindOf(slug, name) {
  const { '': rest = null, ...groups } = kinds[slug] ?? {};
  const key = normalizeName(shownName(name));
  const raw = String(name).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return Object.entries(groups).find(([, words]) => words.some((word) => key.includes(word) || raw.includes(word)))?.[0] ?? rest;
}

export function sameKind(slug, a, b) {
  const x = kindOf(slug, a);
  const y = kindOf(slug, b);
  return !x || !y || x === y;
}

/** 한 가게에서만 파는 이름이면 그 가게 이름 */
export function soldOnlyAt(name) {
  const key = normalizeName(name);
  return soldAt.find(([prefix]) => key.startsWith(prefix))?.[1] ?? null;
}

/** "컵누들"과 "컵누들 매콤한맛"처럼 한쪽 이름이 다른 쪽에 들어 있는지 */
export function sameLine(a, b) {
  const x = normalizeName(shownName(a));
  const y = normalizeName(shownName(b));
  if (Math.min(x.length, y.length) < 2) return x === y;
  return x.includes(y) || y.includes(x);
}

/** API가 준 이름은 밖에서 온 글이므로 화면에 넣기 전에 모양을 본다. */
export function isSafeName(name) {
  if (typeof name !== 'string') return false;
  const text = name.trim();
  if (!text || [...text].length > NAME_MAX) return false;
  if (/[\p{Cc}\p{Cf}\p{Co}\p{Cn}<>{}\\`]/u.test(text)) return false;
  if (/https?:|www\.|:\/\//i.test(text)) return false;
  if (/(세요|십시오|해\s?줘|니다)[.!]?$/.test(text)) return false;
  return /[\p{L}\p{N}]/u.test(text);
}
