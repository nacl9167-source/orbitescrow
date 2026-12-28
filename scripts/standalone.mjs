import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFile(resolve(root, 'dist', path), 'utf8')
let html = await read('index.html')
const script = html.match(/<script type="module"[^>]* src="\.\/(assets\/[\w.-]+\.js)"><\/script>/)
const style = html.match(/<link rel="stylesheet"[^>]* href="\.\/(assets\/[\w.-]+\.css)">/)
assert(script && style, 'Expected one Vite entry and one stylesheet')
const [js, css] = await Promise.all([read(script[1]), read(style[1])])
assert.doesNotMatch(js, /<\/script/i)
assert.doesNotMatch(css, /<\/style/i)
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src https://horizon-testnet.stellar.org https://soroban-testnet.stellar.org https://friendbot.stellar.org; base-uri 'none'; form-action 'none'"
html = html.replace('<head>', () => '<head>\n  <meta http-equiv="Content-Security-Policy" content="' + policy + '">')
  .replace(script[0], () => '<script type="module">' + js + '</script>')
  .replace(style[0], () => '<style>' + css + '</style>')
assert.doesNotMatch(html, /src="\.\/assets\/|href="\.\/assets\//)
const notices = await read('THIRD_PARTY_NOTICES.txt')
await writeFile(resolve(root, 'artifacts/THIRD_PARTY_NOTICES.txt'), notices)
html = html.replace('</body>', () => '<template id="dependency-notices"><pre>' +
  notices.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;') + '</pre></template>\n</body>')
await writeFile(resolve(root, 'ORBITESCROW.html'), html)
console.log('Wrote portable ORBITESCROW.html (' + Buffer.byteLength(html) + ' bytes)')
