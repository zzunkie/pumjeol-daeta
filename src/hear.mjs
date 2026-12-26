// 매대를 보며 말한 대답을 알아듣고, 부를 말을 만든다.
const CLEAR = /있|이써|보여|없|업어|업서|아니|안 ?보/g;
const SHORT_YES = /^(네|예|응|어|그래|오케이)/;

/** "있어"와 "없어" 가운데 마지막에 한 말을 고른다. "없네"의 "네"는 대답으로 치지 않는다. 알아듣지 못하면 null */
export function hear(text) {
  const said = String(text).trim();
  const last = said.match(CLEAR)?.at(-1);
  if (last) return /있|이써|^보여/.test(last) ? 'yes' : 'no';
  return SHORT_YES.test(said) ? 'yes' : null;
}

/** 소리 내어 읽을 이름. 괄호 안의 설명과 기호는 읽지 않는다. */
export const spoken = (name) => name.replace(/\([^)]*\)/g, ' ').replace(/&/g, ' 앤 ').replace(/[^\p{L}\p{N}%. ]/gu, ' ').replace(/\s+/g, ' ').trim();

export const announce = (wanted, name, first) => (first ? `${spoken(wanted)} 대신, 대타. ${spoken(name)}.` : `다음 대타. ${spoken(name)}.`);
