// 정렬 방법을 고르기 전에 .cache의 답으로 세 방법을 나란히 잰다. API는 부르지 않는다.
import { readFile } from 'node:fs/promises';
import { WINDOW_WEEKS } from '../src/config.mjs';
import { WEEKS_NEEDED } from '../src/collect.mjs';
import { METHODS } from '../src/pick.mjs';
import { diversityByMethod, pickFor, shelfNames } from '../src/snapshot.mjs';
import { notOnShelf } from '../src/names.mjs';
import { mergeSameNames, tallyShelf, weeksBack } from '../src/tally.mjs';

const snapshot = JSON.parse(await readFile(process.argv[2] ?? 'data/snapshot.json', 'utf8'));
const weeks = weeksBack(snapshot.window.to, WEEKS_NEEDED);
const methods = Object.keys(METHODS);
const rows = [];
for (const { slug, label } of snapshot.shelves) {
  const read = await Promise.all(weeks.map(async (week) => JSON.parse(await readFile(`.cache/answers/${slug}/${week}.json`, 'utf8'))));
  const tally = tallyShelf(mergeSameNames(read).slice(-WINDOW_WEEKS));
  const names = shelfNames(tally).slice(0, 15);
  const many = [...tally.nodes.values()].filter((node) => node.answers >= 3);
  rows.push({
    매대: label,
    답: tally.total,
    이름: names.length,
    '대타 둘 이상': names.filter((id) => pickFor(id, tally, slug).length >= 2).length,
    '뺀 이름': many.filter((node) => notOnShelf(node.name)).length,
    ...Object.fromEntries(Object.entries(diversityByMethod({ slug, weeks: read }, methods)).map(([method, value]) => [method, value?.toFixed(2) ?? '-'])),
  });
}
console.table(rows);
