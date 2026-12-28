import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

// Collect the notices for code actually rendered into the static app.
// This also works with nested npm dependencies and scoped package names.
export function notices(): Plugin {
  return {
    name: 'orbit-notices',
    apply: 'build',
    generateBundle(_, bundle) {
      const roots = new Set<string>()
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        for (const [module, info] of Object.entries(chunk.modules)) {
          if (!info.renderedLength) continue
          const path = module.replaceAll('\\','/').replace(/^\0/,'')
          const parts = path.match(/^(.+\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)
          if (parts?.[1] && existsSync(join(parts[1],'package.json'))) roots.add(parts[1])
        }
      }
      const notices = [...roots].map(dir => {
        const {name,version,license} = JSON.parse(readFileSync(join(dir,'package.json'),'utf8'))
        const files = readdirSync(dir).filter(path => /^(licen[cs]e|copying|notice)(\.(txt|md))?$/i.test(path))
        if (!files.length) this.error('Missing bundled notice for ' + name)
        const text = files.sort().map(file=>readFileSync(join(dir,file),'utf8').trim()).join('\n\n')
        return name+' '+version+' ('+license+')\n\n'+text
      }).sort()
      if (!notices.some(text=>text.startsWith('@stellar/stellar-sdk '))) this.error('Missing Stellar SDK notice')
      this.emitFile({type:'asset',fileName:'THIRD_PARTY_NOTICES.txt',
        source: ['ORBITESCROW | Browser dependencies',...new Set(notices)].join('\n\n------------------------\n\n').replaceAll('\r','')+'\n'})
    }
  }
}
