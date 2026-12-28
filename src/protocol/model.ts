// Worker input contains labeled training rows and unlabeled evaluation features only.
export type Benchmark = { columns: string[], training: number[][], evaluation: number[][] }
export function bitmap(labels: number[]): Uint8Array {
  if (labels.length !== 240 || labels.some(b => b !== 0 && b !== 1)) throw Error('Expected 240 binary labels')
  const bytes = new Uint8Array(30)
  labels.forEach((bit, i) => { if (bit) bytes[i >> 3]! |= 128 >> (i % 8) })
  return bytes
}

export function bits(bytes: Uint8Array): number[] {
  if (bytes.length !== 30) throw Error('Expected a 30-byte bitmap')
  return Array.from({ length: 240 }, (_, i) => (bytes[i >> 3]! >> (7 - i % 8)) & 1)
}

export function compare(prediction: Uint8Array, key: Uint8Array) {
  const labels = bits(key)
  const mask = bits(prediction).map((bit, i) => bit === labels[i])
  return { mask, correct: mask.filter(Boolean).length }
}

function features(row: number[]) {
  return [1, row[0]! / 1000 - 1, row[1]! / 2 - 1, row[2]! / 2048 - 1, row[3]! / 50 - 1, row[4]! / 50 - 1]
}

// Batch logistic regression. Two fixed training budgets illustrate the one-bit boundary.
export function predict(data: Benchmark, epochs: number, count = data.training.length) {
  if (!Number.isInteger(epochs) || epochs < 1 || epochs > 500) throw Error('Invalid training budget')
  const weights = Array<number>(6).fill(0)
  const logit = (x: number[]) => x.reduce((sum, v, i) => sum + v * weights[i]!, 0)
  const training = data.training.slice(0, count).map(row => ({ x: features(row), y: row[5]! }))
  for (let step = 0; step < epochs; step++) {
    const gradient = Array<number>(6).fill(0)
    for (const { x, y } of training) {
      const residual = y - 1 / (1 + Math.exp(-logit(x)))
      for (let i = 0; i < 6; i++) gradient[i]! += x[i]! * residual
    }
    for (let i = 0; i < 6; i++) weights[i]! += 1.6 * gradient[i]! / training.length
  }
  return bitmap(data.evaluation.map(row => Number(logit(features(row)) >= 0)))
}
