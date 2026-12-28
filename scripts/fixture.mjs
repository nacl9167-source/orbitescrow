import { writeFileSync } from 'node:fs'
import { adjudicate } from '../src/protocol/employer.ts'

let state = 0x0b17be11
const sample = n => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0
  return Math.floor(state / 4294967296 * n)
}
const row = () => [sample(2001), sample(5), sample(4097), sample(101), sample(101)]
const training = Array.from({length:128}, () => {
  const x = row()
  return [...x, adjudicate(x)]
})
// Reserve the next 384 draws to keep the evaluation split stable.
for (let i = 0; i < 384; i++) row()
const data = {
  columns: ['latency_ms','retries','input_tokens','confidence_pct','drift_pct'],
  training,
  evaluation: Array.from({length:240}, row)
}
writeFileSync(new URL('../src/protocol/telemetry.json', import.meta.url), JSON.stringify(data) + '\n')
