import { readFileSync } from 'node:fs';
import { MAX_SHELVES } from './config.mjs';

export const fields = JSON.parse(readFileSync(new URL('../config/fields.json', import.meta.url), 'utf8'));

/** "향 오래가는 섬유유연제 추천해 줘" → "향 오래가는 섬유유연제" */
export function shelfLabel(text) {
  return text
    .trim()
    .replace(/[?？.!]+$/, '')
    .replace(/\s*브랜드\s?중에.*$/, '')
    .replace(/\s*(좀\s*)?(추천해\s?(줘|주세요)|알려\s?(줘|주세요)|뭐\s?(있어|야|가\s?좋아)|어디야)$/, '')
    // "시판 김치 중에 가성비 좋은 거" → "가성비 좋은 시판 김치"
    .replace(/^(.+?)\s*중에\s*(가성비 좋은)\s*(거|것)$/, '$2 $1')
    .replace(/\s*중에\s.*$/, '')
    .replace(/\s*(효과\s*)?(좋은|괜찮은|맛있는)\s*(거|것|제품|브랜드)$/, '')
    .replace(/\s*(제품|브랜드)$/, '')
    .trim();
}

/** 매대 하나로 볼 수 없는 질문이면 이유를 돌려준다. */
export function skipReason(question, { weeksNeeded, excludedWords = fields.excludedWords, mixedWords = fields.mixedWords }) {
  if (question.status !== 'active') return 'retired';
  if (question.region_id) return 'regional';
  // "가장 맛있는 라면과 간편식은?"처럼 분야 전체를 묻는 질문은 다른 종류의 물건이 섞인다.
  if (/[은는]\?$/.test(question.text.trim())) return 'whole-field';
  if (excludedWords.some((word) => question.text.includes(word))) return 'excluded-word';
  // "된장이나 고추장", "간편식"처럼 서로 대신할 수 없는 물건이 한 매대에 섞이는 질문
  if (/[가-힣](이나|나) [가-힣]/.test(question.text) || mixedWords.some((word) => question.text.includes(word))) return 'mixed';
  if ((question.weeks_measured ?? 0) < weeksNeeded) return 'too-new';
  return null;
}

/** 분야마다 번갈아 골라 한 분야가 자리를 다 차지하지 않게 한다. */
export function chooseShelves(byCategory, { weeksNeeded, max = MAX_SHELVES }) {
  const queues = byCategory.map(({ category, questions }) =>
    questions
      .filter((question) => !skipReason(question, { weeksNeeded }))
      .map((question) => ({
        slug: question.slug,
        text: question.text,
        label: shelfLabel(question.text),
        category: { key: category.key, name: category.name, pack: fields.packs[question.slug] ?? category.pack },
      })),
  );
  const chosen = [];
  const seen = new Set();
  for (let round = 0; queues.some((queue) => queue.length > round); round += 1) {
    for (const queue of queues) {
      const shelf = queue[round];
      if (!shelf || seen.has(shelf.slug) || chosen.length === max) continue;
      seen.add(shelf.slug);
      chosen.push(shelf);
    }
  }
  return chosen;
}
