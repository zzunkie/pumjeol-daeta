import { keep, kept } from './base.js';
import { announce, hear } from './hear.mjs';

const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
let deaf = !Recognition; // 마이크를 한 번 거절하면 이 화면에서는 다시 묻지 않는다.
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

let audio;
function ready() {
  audio ??= new AudioContext();
  if (audio.state === 'suspended') audio.resume();
  return audio;
}

/** iPhone은 누른 순간에 시작한 소리만 허락한다. 빈 말을 한 번 읽어 뒤에 부를 이름까지 허락받는다. */
function unlock() {
  ready();
  globalThis.speechSynthesis?.speak(new SpeechSynthesisUtterance(' '));
}

/** 야구장 오르간처럼 들리는 짧은 가락. 음원 파일 없이 그 자리에서 만든다. */
function organ(notes, step = 0.13) {
  const { currentTime: start, destination } = ready();
  notes.forEach((note, i) => {
    for (const [ratio, volume] of [[1, 0.09], [2, 0.05], [3, 0.02]]) {
      const [tone, gain] = [audio.createOscillator(), audio.createGain()];
      const at = start + i * step;
      const long = i === notes.length - 1 ? step * 3 : step;
      tone.type = 'triangle';
      tone.frequency.value = 440 * 2 ** ((note - 69) / 12) * ratio;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(volume, at + 0.015);
      gain.gain.setValueAtTime(volume, at + long * 0.8);
      gain.gain.linearRampToValueAtTime(0, at + long);
      tone.connect(gain).connect(destination);
      tone.start(at);
      tone.stop(at + long);
    }
  });
  return wait((notes.length + 2) * step * 1000);
}

/** 있다고 답했을 때 들리는 관중 소리 */
function crowd() {
  const { currentTime: at, sampleRate, destination } = ready();
  const buffer = audio.createBuffer(1, sampleRate * 1.1, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  const [noise, band, gain] = [audio.createBufferSource(), audio.createBiquadFilter(), audio.createGain()];
  noise.buffer = buffer;
  Object.assign(band, { type: 'bandpass' }).frequency.value = 1100;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(0.16, at + 0.18);
  gain.gain.linearRampToValueAtTime(0, at + 1.1);
  noise.connect(band).connect(gain).connect(destination);
  noise.start(at);
}

/** 장내 방송처럼 낮고 느리게 읽는다. 읽기가 끝났다는 신호를 주지 않는 브라우저가 있어 시간도 함께 잰다. */
function speak(text) {
  const synth = globalThis.speechSynthesis;
  if (!synth) return wait(900);
  synth.cancel();
  const line = Object.assign(new SpeechSynthesisUtterance(text), { lang: 'ko-KR', rate: 0.92, pitch: 0.8 });
  const voice = synth.getVoices().find((each) => each.lang.replace('_', '-') === 'ko-KR');
  if (voice) line.voice = voice;
  return Promise.race([new Promise((resolve) => { line.onend = line.onerror = resolve; synth.speak(line); }), wait(2500 + text.length * 220)]);
}

export async function playCall(wanted, name) {
  unlock();
  await organ([67, 72, 76, 79]);
  await speak(announce(wanted, name, true));
  crowd();
}

const askEnding = (found) => ({
  status: found.length ? '부탁한 사람에게 물어보세요.' : '부탁한 사람에게 알려 주세요.',
  button: found.length === 1 ? '이거 살지 물어보기' : found.length ? `${found.length}개 중에 뭐 살지 물어보기` : '대타도 없다고 알리기',
});
const ROWS = 4; // 낮은 화면에서도 단추가 보이도록 이름은 넷까지만 늘어놓고, 다섯째부터는 앞줄을 접는다.

/**
 * 대타를 한 명씩 부르고 "있어", "없어"를 듣는다. 있다고 한 id만 모아 돌려준다.
 * players: 매대에 놓인 순서의 { id, name, price }, need: 몇 개를 찾으면 그만 부를지, ending: 다 부른 뒤의 안내와 단추
 */
export function openCall({ wanted, players, need = 2, ending = askEnding }) {
  const name = el('p', { className: 'now' });
  const count = el('p', { className: 'turn' });
  const status = el('p', { className: 'ears' });
  status.setAttribute('role', 'status');
  const rows = players.map((each) => el('li', {}, el('b', { textContent: each.name }), el('span', { textContent: each.price ?? '' }), el('i')));
  const [no, yes] = [['없어', 'no'], ['있어', 'yes']].map(([label, value]) => el('button', { type: 'button', className: value, textContent: label, value }));
  const close = el('button', { type: 'button', className: 'quit', textContent: '그만 부르기' });
  const mute = el('button', { type: 'button', className: 'mute' });
  const board = el('dialog', { className: 'stadium' }, el('div', { className: 'over' }, el('p', { className: 'for', textContent: `${wanted} 대신` }), mute), count, name, status, el('ol', { className: 'roster' }, ...rows), el('div', { className: 'answer' }, no, yes), close);
  document.body.append(board);
  board.showModal();
  board.tabIndex = -1;
  board.focus(); // 첫 단추에 초점 테두리가 붙지 않게 화면 자체가 초점을 받는다.

  // 소리를 끄면 이름은 글자로만 넘기고 마이크도 쓰지 않는다. 고른 것은 이 휴대폰에 남는다.
  let quiet = kept('quiet') === true;
  const nameMute = () => { mute.textContent = quiet ? '소리 켜기' : '소리 끄기'; };
  nameMute();
  if (!quiet) unlock();

  let recognizer;
  let settle;
  let over = false;
  const stopListening = () => {
    if (recognizer) recognizer.onend = recognizer.onresult = recognizer.onerror = null;
    recognizer?.abort();
    recognizer = null;
  };
  const listen = () => {
    if (deaf || quiet || over || !settle) {
      if (deaf || quiet) {
        status.textContent = deaf ? '마이크를 쓸 수 없습니다. 아래 단추로 답하세요.' : '아래 단추로 답하세요.';
        board.classList.remove('hearing');
      }
      return;
    }
    recognizer = Object.assign(new Recognition(), { lang: 'ko-KR', interimResults: true, maxAlternatives: 3 });
    recognizer.onstart = () => { status.textContent = '듣고 있습니다. “있어” 또는 “없어”'; board.classList.add('hearing'); };
    recognizer.onresult = ({ results }) => {
      const answer = [...results].flatMap((result) => [...result].map(({ transcript }) => hear(transcript))).find(Boolean);
      if (answer) settle?.(answer);
    };
    recognizer.onerror = ({ error }) => {
      if (['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported', 'network'].includes(error)) deaf = true;
    };
    recognizer.onend = () => { if (settle) setTimeout(listen, 250); };
    try {
      recognizer.start();
    } catch {
      deaf = true;
      listen();
    }
  };
  const ask = () => new Promise((resolve) => { settle = (answer) => { settle = null; stopListening(); board.classList.remove('hearing'); resolve(answer); }; });
  mute.addEventListener('click', () => {
    quiet = !quiet;
    keep('quiet', quiet);
    nameMute();
    stopListening();
    if (quiet) {
      globalThis.speechSynthesis?.cancel();
      audio?.suspend();
    } else unlock();
    if (settle) listen();
  });
  [no, yes].forEach((button) => button.addEventListener('click', () => settle?.(button.value)));

  const run = async () => {
    const found = [];
    for (const [i, each] of players.entries()) {
      if (found.length === need) break;
      count.textContent = `대타 ${i + 1}번`;
      name.replaceChildren(el('span', { textContent: each.name })); // 새로 넣어야 이름이 넘어가는 움직임이 다시 나온다.
      name.style.setProperty('--fit', Math.max(4, [...each.name].length));
      status.textContent = '매대에서 찾아보세요.';
      rows.forEach((row, n) => { row.hidden = n < i - ROWS + 1 || n >= Math.max(ROWS, i + 1); });
      rows[i].className = 'up';
      const answered = ask(); // 이름을 부르는 중에도 단추를 누를 수 있다.
      const mine = settle;
      (async () => {
        if (!quiet) await organ(i ? [72, 79] : [67, 72, 76, 79, 76, 79]);
        if (settle === mine && !quiet) await speak(announce(wanted, each.name, i === 0));
        if (settle === mine) listen();
      })();
      const answer = await answered;
      globalThis.speechSynthesis?.cancel();
      rows[i].className = answer;
      if (answer === 'yes') { found.push(each.id); if (!quiet) crowd(); }
      await wait(450);
    }
    if (over) return [];
    count.textContent = found.length ? '매대에 있는 대타' : '대타가 없습니다';
    name.textContent = found.length ? players.filter((each) => found.includes(each.id)).map((each) => each.name).join(', ') : '모두 없음';
    name.style.setProperty('--fit', Math.max(4, [...name.textContent].length));
    status.textContent = ending(found).status;
    if (found.length && !quiet) await speak(`${found.length === 1 ? '한' : '두'} 개 찾았습니다.`);
    return found;
  };

  return new Promise((resolve) => {
    const finish = (found) => {
      over = true;
      settle = null;
      stopListening();
      globalThis.speechSynthesis?.cancel();
      board.remove();
      resolve(found);
    };
    close.addEventListener('click', () => finish(null));
    board.addEventListener('cancel', (event) => { event.preventDefault(); finish(null); });
    run().then((found) => {
      if (over) return;
      const next = el('button', { type: 'button', className: 'yes', textContent: ending(found).button });
      next.addEventListener('click', () => finish(found));
      board.querySelector('.answer').replaceChildren(next);
      close.textContent = ending(found).back ?? '매대로 돌아가기';
    });
  });
}


