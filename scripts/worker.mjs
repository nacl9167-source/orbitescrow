// A separate process. Its signing key exists only in the worker's memory.
// No answer generator, label file, employer salt or precomputed bitmap is imported.
import { Keypair } from '@stellar/stellar-sdk/base'
import { predict } from '../src/protocol/model.ts'
import data from '../src/protocol/telemetry.json' with { type: 'json' }
import { hex, digestDataset, predictOp, invoke, addr, uint } from '../src/protocol/wire.ts'
import { server, testnet, send, orderState } from '../src/protocol/rpc.ts'

const dataset = digestDataset(data)
if (!process.send) {
  for (const epochs of [6,5]) console.log(JSON.stringify({dataset,epochs,prediction:hex(predict(data,epochs))}))
} else {
  const worker = Keypair.random()
  const rpc = server()
  process.on('message', async ({contract, id, epochs, action}) => {
    try {
      await testnet(rpc)
      const order = await orderState(rpc,contract,id)
      if (order.terms.worker !== worker.publicKey() || order.terms.dataset !== dataset)
        throw Error('Worker or dataset mismatch')
      if (!['predict','dispute'].includes(action)) throw Error('Unsupported worker action')
      const prediction = action === 'predict' ? predict(data,epochs) : null
      const op = prediction ? predictOp(contract,id,prediction) :
        invoke(contract,'raise_dispute',uint(id),addr(worker.publicKey()))
      const tx = await send(rpc,worker,op)
      process.send({hash:tx.txHash,prediction:prediction && hex(prediction)})
    } catch (err) { process.send({error:err.message}) }
  })
  process.send({worker:worker.publicKey(),dataset})
}
