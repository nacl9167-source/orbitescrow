export const seconds = 105
export const fps = 24
// All cue times lie on frame boundaries at 24 Hz.
export const cues = [
  [0.25,3.625,'How do you pay an AI agent for an answer you haven’t seen?'],
  [3.875,6.875,'And how does the agent know you’ll pay?'],
  [7.25,12.625,'ORBITESCROW puts the scoring rule and the XLM in one Soroban contract.'],
  [13,17.375,'Atlas commits to a salted answer key before Nova submits any predictions.'],
  [17.5,21.5,'CAP-84 routes equal XLM deposits to two distinct order IDs.'],
  [22,25.25,'Nova trains on 128 synthetic examples.'],
  [25.375,28.75,'Nova signs 240 predictions packed into just 30 bytes.'],
  [29.25,32.375,'Soroban checks the reveal against the SHA-256 commitment.'],
  [32.5,35.25,'Scoring and payment happen in one transaction.'],
  [35.75,38.5,'No delivery? Anyone can trigger a refund.'],
  [38.625,41.75,'No reveal and no ruling? A keeper can release the reward.'],
  [42.25,46.375,'Order A meets the threshold. Nova receives 1,200 test XLM.'],
  [46.875,51.375,'Order B scores 225. The same amount goes back to Atlas.'],
  [52.125,55.5,'A single prediction changed the outcome. Question 73.'],
  [55.875,58.625,'What if Atlas changes the answer key?'],
  [58.75,61.125,'Keep the salt fixed. Flip one bit.'],
  [61.5,65.625,'Testnet RPC rejected the edit and a replay in two simulations.'],
  [66.125,70.625,'The proof trail links the contract, its WASM hash and all 25 transactions.'],
  [70.875,73.125,'Follow a settlement to Stellar Expert.'],
  [73.375,77.625,'Here is the contract’s return value for Order A. Exactly 226.'],
  [78,81.875,'Order B returned 225 on the very next ledger.'],
  [82.25,85.5,'You can run a fresh order with temporary Testnet keys.'],
  [85.625,88.375,'These browser receipts came from two more runs.'],
  [88.75,93.125,'The verifier checks signed transactions against Testnet RPC.'],
  [93.25,98.25,'Six closed orders. Nineteen contract events. Zero XLM left locked.'],
  [98.75,104.5,'Commit the key. Score the work. Settle on Stellar.'],
]
export const chapters = [
  [7,'01','Live Testnet','Soroban 30 · Bell'],
  [12.85,'02','Commit & predict','Guided proof replay'],
  [29,'03','Reveal & settle','Guided proof replay'],
  [42,'04','One-bit boundary','Native XLM settlement'],
  [55.8,'05','Tamper check','Local recomputation + saved RPC diagnostics'],
  [66.8,'06','Proof trail','Confirmed transactions'],
  [73.2,'07','Stellar Expert','Public Testnet explorer'],
  [82,'08','Browser orders','Captured Chrome receipts'],
  [88.5,'09','Independent audit','Read-only Testnet RPC'],
]
const timecode = seconds=>{
  const ms = Math.round(seconds*1000)
  return new Date(ms).toISOString().slice(11,23).replace('.',',')
}
// Preserve complete phrases at line breaks. Each sidecar line is at most 42 characters.
const breakBefore = {
  1:'for an answer', 3:'and the XLM', 4:'before Nova', 5:'to two', 7:'packed into',
  8:'against the SHA', 9:'in one transaction', 11:'A keeper', 12:'Nova receives',
  13:'The same amount', 14:'Question 73', 17:'and a replay', 18:'its WASM hash',
  20:'for Order A', 21:'on the very', 22:'with temporary', 23:'came from',
  24:'transactions against', 25:'contract events', 26:'Settle on Stellar',
}
export const srt = cues.map(([start,end,text],i)=>{
  const phrase=breakBefore[i+1]
  const line=phrase?text.replace(' '+phrase,'\n'+phrase):text
  if(line.split('\n').some(l=>l.length>42))throw Error('Long subtitle '+(i+1))
  return [i+1,timecode(start)+' --> '+timecode(end),line,''].join('\n')
}).join('\n')+'\n'
