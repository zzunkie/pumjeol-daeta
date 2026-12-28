// 링크 미리보기 그림(web/og/*.png, 1200×630)을 그린다. Chrome과 ffmpeg가 필요하다.
// 매대 목록이 바뀌었을 때만 다시 돌린다. 그림이 없는 매대는 첫 화면 그림을 쓴다.
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { ATTRIBUTION, SITE_NAME } from '../src/config.mjs';
import { esc } from '../src/html.mjs';
import { packSvg } from '../src/packs.mjs';
import { cards } from '../src/site.mjs';

const run = promisify(execFile);
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [WIDTH, HEIGHT, PER_SHOT] = [1200, 630, 12];

const STYLE = `*{box-sizing:border-box;margin:0}body{width:${WIDTH}px;font-family:Pretendard,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;color:#14181b;word-break:keep-all}
@font-face{font-family:Board;src:url(${new URL("../web/fonts/board.woff2", import.meta.url)})}@font-face{font-family:BoardRest;src:url(${new URL("../web/fonts/board-rest.woff2", import.meta.url)})}h2,footer b{font-family:Board,BoardRest;font-weight:400}
section{position:relative;height:${HEIGHT}px;overflow:hidden;background:#dde3e8 radial-gradient(circle,#c3ccd3 4px,transparent 4.5px) 0 0/40px 40px}
header{height:232px;padding:34px 56px 0;background:#fff;border-bottom:4px solid #14181b}h2{font-size:76px;line-height:1.1;white-space:nowrap}p{margin-top:14px;font-size:38px;font-weight:600;color:#56606a}
.row{position:absolute;left:0;right:0;bottom:84px;display:flex;justify-content:center;align-items:flex-end;gap:110px}.row svg{display:block;width:212px}.hole{width:196px;height:256px;border:6px dashed #7d8891;border-bottom:0;background:rgb(255 255 255/.5)}
footer{position:absolute;left:0;right:0;bottom:0;height:84px;padding:0 56px;display:flex;justify-content:space-between;align-items:center;background:#ffd400;font-size:36px;font-weight:800}footer span{font-size:28px;font-weight:600}`;

const card = ({ title, line, pack }) =>
  `<section><header><h2 style="font-size:${Math.min(76, Math.floor(1080 / [...title].length / 0.88))}px">${esc(title)}</h2><p>${esc(line)}</p></header><div class="row">${packSvg(pack, 0)}<div class="hole"></div>${packSvg(pack, 1)}</div><footer><b>${SITE_NAME}</b><span>${ATTRIBUTION}</span></footer></section>`;

const list = cards(JSON.parse(await readFile('data/snapshot.json', 'utf8')));
const work = await mkdtemp(path.join(tmpdir(), 'og-'));
await rm('web/og', { recursive: true, force: true });
await mkdir('web/og', { recursive: true });
for (let start = 0; start < list.length; start += PER_SHOT) {
  const group = list.slice(start, start + PER_SHOT);
  const [html, shot] = [path.join(work, 'cards.html'), path.join(work, 'shot.png')];
  await writeFile(html, `<!doctype html><meta charset="utf-8"><style>${STYLE}</style>${group.map(card).join('')}`);
  await run(CHROME, ['--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1', `--user-data-dir=${path.join(work, 'profile')}`, `--window-size=${WIDTH},${HEIGHT * group.length}`, `--screenshot=${shot}`, `file://${html}`], { timeout: 60000 });
  await run('ffmpeg', ['-v', 'error', '-y', '-threads', '1', '-i', shot, ...group.flatMap(({ name }, i) => ['-vf', `crop=${WIDTH}:${HEIGHT}:0:${HEIGHT * i}`, '-frames:v', '1', `web/og/${name}.png`])]);
}
await rm(work, { recursive: true, force: true });
console.log(`web/og: 그림 ${list.length}장`);
