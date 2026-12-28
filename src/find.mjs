// 브라우저와 Node에서 함께 쓴다. 이름의 일부나 첫소리("ㅊㅈ")로 매대의 품목을 찾는다.
const FIRST = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const squash = (text) => text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const firsts = (text) => [...text].map((char) => (/[가-힣]/.test(char) ? FIRST[Math.floor((char.charCodeAt(0) - 0xac00) / 588)] : char)).join('');

/** 똑같은 이름, 앞에서부터 맞는 이름, 가운데가 맞는 이름 순이다. 그 안에서는 매대에서 답에 많이 나온 품목이 먼저다. */
export function find(index, text) {
  const wanted = squash(text);
  if (!wanted) return [];
  const byFirst = /^[ㄱ-ㅎ]{2,}$/.test(wanted);
  const at = (name) => (byFirst ? firsts(squash(name)) : squash(name)).indexOf(wanted);
  const order = ({ name, at: found }) => (squash(name) === wanted ? 0 : found === 0 ? 1 : 2);
  const shelves = Object.entries(index.shelves);
  const items = shelves
    .flatMap(([slug, shelf]) => Object.entries(shelf.paths).map(([id, path], rank) => ({ slug, id, path, name: shelf.names[id], label: shelf.label, at: at(shelf.names[id]), rank })))
    .filter((row) => row.at >= 0)
    .toSorted((x, y) => order(x) - order(y) || x.rank - y.rank);
  return [...items, ...shelves.filter(([, shelf]) => at(shelf.label) >= 0).map(([slug, shelf]) => ({ slug, name: shelf.label, label: '매대', path: shelf.path }))];
}
