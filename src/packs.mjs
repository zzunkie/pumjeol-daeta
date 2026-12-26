// 상품 사진과 로고 대신 직접 그린 포장 모양을 쓴다.
const SHAPES = {
  bottle:
    '<path d="M44 6h32v18H44z" fill="var(--cap)"/><path d="M40 24h40c0 12 18 16 18 34v78c0 6-4 10-10 10H32c-6 0-10-4-10-10V58c0-18 18-22 18-34z"/>',
  roll: '<path d="M14 40h92v106H14z"/><ellipse cx="60" cy="40" rx="46" ry="16" fill="var(--cap)"/><ellipse cx="60" cy="40" rx="15" ry="6" fill="#fff"/>',
  cup: '<path d="M12 30h96l-13 112c0 3-3 4-6 4H31c-3 0-6-1-6-4z"/><path d="M8 18h104v14H8z" fill="var(--cap)"/>',
  bag: '<path d="M18 22c10 5 74 5 84 0 5 40 5 84 0 124-14-6-70-6-84 0-5-40-5-84 0-124z"/><path d="M18 8l7 6 7-6 7 6 7-6 7 6 7-6 7 6 7-6 7 6 7-6 7 6 7-6v16c-10 5-74 5-84 0z" fill="var(--cap)"/>',
  box: '<path d="M16 24h88v122H16z"/><path d="M16 24L28 10h64l12 14z" fill="var(--cap)"/>',
};

const COLORS = [
  ['#d8432b', '#8f2414'],
  ['#1f7a55', '#0f4a32'],
  ['#e39a00', '#9a6500'],
  ['#2a5d9f', '#173a68'],
  ['#8d3a5c', '#5a1f38'],
  ['#3f474d', '#1d2226'],
];

/** order: 대타 가운데 몇 번째인지. 한 매대에 놓인 포장은 색이 겹치지 않고, 받는 사람 화면에서도 같은 색이다. */
export function packSvg(shape, order) {
  const [body, cap] = COLORS[order % COLORS.length];
  return `<svg viewBox="0 0 120 150" aria-hidden="true" focusable="false" style="--cap:${cap}" fill="${body}">${SHAPES[shape] ?? SHAPES.box}</svg>`;
}
