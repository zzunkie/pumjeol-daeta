import { packSvg } from './packs.mjs';

export const { base, page } = document.body.dataset;
export const $ = (selector, root = document) => root.querySelector(selector);

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

let indexPromise;
export function loadIndex() {
  indexPromise ??= fetch(`${base}names.json`, { signal: AbortSignal.timeout(20000) }).then((response) => {
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  });
  return indexPromise.catch((error) => {
    indexPromise = undefined;
    throw error;
  });
}

/** 이 휴대폰에만 남기는 값. 저장소를 막아 둔 브라우저에서는 이번 화면에서만 쓴다. */
export function keep(key, value) {
  try {
    localStorage.setItem(`pumjeol-daeta.${key}`, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function kept(key) {
  try {
    return JSON.parse(localStorage.getItem(`pumjeol-daeta.${key}`));
  } catch {
    return null;
  }
}

export function loadSaved() {
  const saved = kept('saved');
  return Array.isArray(saved) ? saved.filter((entry) => entry?.wanted?.id && entry.pick?.name) : [];
}

/** 공유 창 → 복사 → 직접 복사할 글상자 순으로 넘어간다. */
export async function send(text, url, status) {
  status.hidden = false;
  if (navigator.share) {
    status.textContent = '공유 창에서 보낼 사람을 고르세요.';
    try {
      await navigator.share(url ? { text, url } : { text });
      status.textContent = url ? '보냈습니다. 받은 사람이 링크를 열면 바로 볼 수 있습니다.' : '보냈습니다.';
      return;
    } catch (error) {
      if (error.name === 'AbortError') {
        status.textContent = '아직 보내지 않았습니다. 단추를 다시 누르면 공유 창이 열립니다.';
        return;
      }
    }
  }
  const full = url ? `${text}\n${url}` : text;
  try {
    await navigator.clipboard.writeText(full);
    status.textContent = '메시지를 복사했습니다. 대화창에 붙여 넣으세요.';
  } catch {
    const box = el('textarea', { value: full, readOnly: true, rows: 4 });
    status.replaceChildren('공유 창이 열리지 않습니다. 아래 글을 길게 눌러 복사하세요.', box);
    box.select();
  }
}

export const won = (price) => `${price.toLocaleString('ko-KR')}원`;

export function priceOf(shelf, id, place) {
  const price = shelf.prices?.[id]?.[place];
  return price ? won(price) : '';
}

export function packFigure(shelf, wanted, choice) {
  const order = shelf.subs[wanted.id].indexOf(choice.id);
  const figure = el('span', { className: 'figure' });
  figure.innerHTML = packSvg(shelf.pack, order); // 직접 그린 그림만 들어간다. 이름은 아래에서 글자로 넣는다.
  figure.append(el('span', { className: 'label', textContent: choice.name }));
  return figure;
}

/** 목록을 받아 화면을 채운다. 느리거나 받지 못하면 메시지에 적힌 이름으로 답할 수 있다고 알린다. */
export async function openLink(root, render, { slow, failed }) {
  const timer = setTimeout(() => {
    const wait = $('[data-wait]', root);
    if (wait) wait.textContent = slow;
  }, 4000);
  try {
    root.replaceChildren(...render(await loadIndex()));
  } catch {
    root.replaceChildren(
      el('h1', { textContent: '자료를 받지 못했습니다' }),
      el('p', { className: 'lead', textContent: failed }),
      el('button', { className: 'send ready', textContent: '다시 열기', onclick: () => location.reload() }),
    );
  } finally {
    clearTimeout(timer);
  }
}

/** 찾는 칸 아래에 맞는 이름을 늘어놓는다. row는 이름 하나를 어떻게 보여 줄지, none은 없을 때 보여 줄 줄이다. */
export function setUpHits(form, { search, row, extra = () => [], none, failed = [] }) {
  form.hidden = false;
  const [input, hits] = [$('input', form), $('[data-hits]', form)];
  const say = (...nodes) => hits.replaceChildren(el('li', {}, ...nodes));
  const show = async () => {
    const text = input.value.trim();
    if (!text) return hits.replaceChildren();
    const slow = setTimeout(() => say('목록을 받는 중입니다.'), 1500);
    let rows;
    try {
      rows = search(await loadIndex(), text);
    } catch {
      rows = null;
    } finally {
      clearTimeout(slow);
    }
    if (input.value.trim() !== text) return undefined;
    const more = extra(text).map((node) => el('li', {}, node));
    if (!rows) return hits.replaceChildren(el('li', {}, '목록을 받지 못했습니다. ', ...failed), ...more);
    if (!rows.length && !more.length) return say(...none(text));
    return hits.replaceChildren(...rows.slice(0, 8).map((each) => el('li', {}, row(each))), ...more);
  };
  input.addEventListener('input', show);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    $('a, button', hits)?.click();
  });
  return { clear: () => { input.value = ''; hits.replaceChildren(); input.focus(); } };
}
