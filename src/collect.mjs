import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { WINDOW_WEEKS } from './config.mjs';
import { GenRankError } from './genrank.mjs';
import { chooseShelves, fields } from './shelves.mjs';
import { isWeekStart, reduceWeek, weeksBack } from './tally.mjs';

// 이번 기간과 한 주 전 기간을 견주려면 한 주를 더 읽는다.
export const WEEKS_NEEDED = WINDOW_WEEKS + 1;

/** 끝난 전국 측정 가운데 가장 최근 주 */
export function latestCompleted(runs) {
  const weeks = runs
    .filter((run) => run.scope === 'national' && run.status === 'completed' && isWeekStart(run.week_start))
    .map((run) => run.week_start)
    .sort();
  return weeks.at(-1) ?? null;
}

async function cached(dir, name, load) {
  const file = path.join(dir, name);
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    const value = await load();
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify(value));
    await rename(`${file}.tmp`, file);
    return value;
  }
}

/**
 * 새 주가 끝났으면 매대별 답을 읽는다. 확정된 주의 답은 바뀌지 않으므로 한 번만 읽고 .cache에서 꺼내 쓴다.
 * 하나라도 읽지 못하면 오류로 끝나고, 부르는 쪽은 지난 자료를 그대로 쓴다.
 */
export async function collect(client, { cacheDir, have = null, dailyLimit = Infinity, log = () => {} }) {
  const { body, stale } = await client.get('/runs');
  if (stale) throw new GenRankError('측정 상태가 지난 응답이라 다음에 다시 봅니다.', { code: 'STALE_RUNS' });
  const week = latestCompleted(body.runs);
  if (!week) throw new GenRankError('끝난 측정이 없습니다.', { code: 'NO_RUN' });
  if (week === have) return { week, unchanged: true };

  const byCategory = [];
  for (const category of fields.categories) {
    const questions = await cached(cacheDir, `questions/${week}/${category.key}.json`, async () => {
      const { body: list } = await client.get(`/categories/${category.key}/questions`, { limit: 200 });
      return list.questions.map(({ slug, text, status, region_id, weeks_measured }) => ({ slug, text, status, region_id, weeks_measured }));
    });
    byCategory.push({ category, questions });
  }

  const shelves = chooseShelves(byCategory, { weeksNeeded: WEEKS_NEEDED });
  const weeks = weeksBack(week, WEEKS_NEEDED);
  log(`${week} 주: 매대 ${shelves.length}개, ${weeks.length}주`);

  const collected = [];
  for (const shelf of shelves) {
    const readWeek = (each) =>
      cached(cacheDir, `answers/${shelf.slug}/${each}.json`, async () => {
        if (client.calls >= dailyLimit) {
          throw new GenRankError('오늘 한도에 닿아 멈춥니다. 읽은 주는 .cache에 남아 내일 이어서 읽습니다.', { code: 'DAILY_LIMIT' });
        }
        const { body: result } = await client.get(`/questions/${shelf.slug}/results`, { week: each });
        return reduceWeek(result, { slug: shelf.slug, week: each });
      });
    try {
      const read = [];
      for (const each of weeks) read.push(await readWeek(each));
      collected.push({ ...shelf, weeks: read });
    } catch (error) {
      // 한 주라도 재지 않은 질문은 기간이 달라지므로 매대에서 뺀다. 다른 오류는 전체를 멈춘다.
      if (error.code !== 'WEEK_NOT_MEASURED') throw error;
      log(`${shelf.slug}: 재지 않은 주가 있어 뺍니다.`);
    }
  }
  return { week, unchanged: false, shelves: collected };
}
