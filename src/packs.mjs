// 상품 사진과 로고 대신 직접 그린 포장 모양을 쓴다. 이름은 가운데의 흰 상표 자리에 글자로 얹는다.
const SHAPES = {
  bottle: `<path d="M45 4h30v17H45z" fill="var(--cap)"/><path d="M50 6h3v13h-3zM58 6h3v13h-3zM66 6h3v13h-3z" fill="#fff" opacity=".28"/>
<path d="M42 23h36c0 13 20 16 20 35v80c0 6-4 10-10 10H32c-6 0-10-4-10-10V58c0-19 20-22 20-35z"/><path d="M84 40c9 5 14 9 14 18v80c0 6-4 10-10 10h-9c5 0 8-4 8-10V58c0-8-1-13-3-18z" fill="#000" opacity=".16"/><path d="M34 50c-3 3-4 6-4 10v6h6v-8c0-4 0-6-2-8z" fill="#fff" opacity=".45"/>
<path d="M22 72h76v48H22z" fill="#fff"/><path d="M22 72h76v5H22zM22 115h76v5H22z" fill="var(--cap)"/>`,
  roll: `<path d="M14 36h92v104c0 9-20 9-46 9s-46 0-46-9z"/><path d="M88 40h18v100c0 5-7 8-18 9z" fill="#000" opacity=".14"/><path d="M14 68h92v50H14z" fill="#fff"/><path d="M14 68h92v5H14zM14 113h92v5H14z" fill="var(--cap)"/>
<ellipse cx="60" cy="36" rx="46" ry="16" fill="#fff"/><ellipse cx="60" cy="36" rx="46" ry="16" fill="none" stroke="var(--cap)" stroke-width="3"/><ellipse cx="60" cy="36" rx="30" ry="10" fill="none" stroke="#c9d0d6" stroke-width="2"/><ellipse cx="60" cy="36" rx="15" ry="5.5" fill="var(--cap)"/>`,
  cup: `<path d="M12 28h96l-12 114c0 4-3 6-7 6H31c-4 0-7-2-7-6z"/><path d="M90 28h18l-12 114c0 4-3 6-7 6h-9z" fill="#000" opacity=".15"/><path d="M16.5 70h87l-5 48h-77z" fill="#fff"/><path d="M16.5 70h87l-.5 5H17zM21 113h78l-.5 5h-77z" fill="var(--cap)"/>
<path d="M8 14c0-3 2-5 5-5h94c3 0 5 2 5 5v15H8z" fill="var(--cap)"/><path d="M8 22h104v3H8z" fill="#fff" opacity=".3"/>`,
  bag: `<path d="M18 20c10 5 74 5 84 0 5 40 5 86 0 126-14-6-70-6-84 0-5-40-5-86 0-126z"/><path d="M90 23c5-1 9-2 12-3 5 40 5 86 0 126-4-2-8-3-13-3 6-40 6-80 1-120z" fill="#000" opacity=".15"/><path d="M27 30c-3 10-4 20-4 32l5-1c0-11 1-21 4-30z" fill="#fff" opacity=".45"/>
<path d="M18 5l7 6 7-6 7 6 7-6 7 6 7-6 7 6 7-6 7 6 7-6 7 6 7-6v16c-10 5-74 5-84 0z" fill="var(--cap)"/><rect x="21" y="68" width="78" height="52" rx="6" fill="#fff"/><path d="M27 68h66c4 0 6 2 6 6H21c0-4 2-6 6-6z" fill="var(--cap)"/>`,
  box: `<path d="M14 26h92v122H14z"/><path d="M14 26L28 8h64l14 18z" fill="var(--cap)"/><path d="M54 8h12l3 18H51z" fill="#fff" opacity=".28"/><path d="M92 26h14v122H92z" fill="#000" opacity=".15"/><path d="M21 68h78v50H21z" fill="#fff"/><path d="M21 68h78v5H21z" fill="var(--cap)"/>`,
};

const COLORS = [
  ['#d8432b', '#8f2414'],
  ['#1f7a55', '#0f4a32'],
  ['#e39a00', '#8a5a00'],
  ['#2a5d9f', '#173a68'],
  ['#8d3a5c', '#5a1f38'],
  ['#4a545c', '#1d2226'],
];

/** order: 대타 가운데 몇 번째인지. 한 매대에 놓인 포장은 색이 겹치지 않고, 받는 사람 화면에서도 같은 색이다. */
export function packSvg(shape, order) {
  const [body, cap] = COLORS[order % COLORS.length];
  return `<svg viewBox="0 0 120 150" aria-hidden="true" focusable="false" style="--cap:${cap}" fill="${body}">${SHAPES[shape] ?? SHAPES.box}</svg>`;
}
