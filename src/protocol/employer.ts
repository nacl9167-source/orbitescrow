import { bitmap } from './model.ts'

// Public, synthetic evaluation fixture for reproducibility. A real employer
// would keep its held-out labels private outside this demonstrator.
export function adjudicate(row: number[]) {
  const latency = row[0]! / 1000 - 1
  const retries = row[1]! / 2 - 1
  const tokens = row[2]! / 2048 - 1
  const confidence = row[3]! / 50 - 1
  const drift = row[4]! / 50 - 1
  return Number(latency + 1.2 * retries + .45 * tokens - 2 * confidence +
    1.55 * drift + .8 * latency * drift - .3 > 0)
}
export const answerKey = (rows: number[][]) => bitmap(rows.map(adjudicate))
