// Writes /licences.txt at build time: the licence of every npm package that ends up in the
// bundle, as MIT, BSD and Apache licences ask for their notices to travel with the code.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

/** The package directory for a module id inside node_modules, or null. */
function packageDir(id: string): string | null {
  const m = id.replace(/\\/g, '/').match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)
  return m ? m[1] : null
}

const LICENCE_FILE = /^(licen[cs]e|copying|notice)(\.(md|txt))?$/i

export function licences(): Plugin {
  return {
    name: 'boostelo-licences',
    apply: 'build',
    generateBundle(_, bundle) {
      const dirs = new Set<string>()
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        for (const id of Object.keys(chunk.modules)) {
          const dir = packageDir(id)
          if (dir) dirs.add(dir)
        }
      }
      const sections = [...dirs]
        .map((dir) => {
          const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
            name: string
            version: string
            license?: string
          }
          const files = existsSync(dir) ? readdirSync(dir).filter((f) => LICENCE_FILE.test(f)).sort() : []
          const text = files.map((f) => readFileSync(join(dir, f), 'utf8').trim()).join('\n\n')
          return { name: pkg.name, body: `${pkg.name} ${pkg.version} (${pkg.license ?? 'see licence'})\n\n${text || 'No licence file in the package.'}` }
        })
        .filter((s, i, all) => all.findIndex((t) => t.name === s.name) === i)
        .sort((a, b) => a.name.localeCompare(b.name))
      const header = [
        'BoostElo is free software under the GNU General Public License, version 3 or later.',
        'Source: https://github.com/dorukcs/boostelo',
        '',
        'Shipped separately, each with its own licence file:',
        '  Stockfish (GPL-3.0): /engine/COPYING.txt',
        '  Chessnut pieces by Alexis Luengas (Apache 2.0): /pieces/chessnut/LICENSE.txt',
        '  Lichess puzzle database (CC0): https://database.lichess.org/#puzzles',
        '',
        `Packages bundled into the site (${sections.length}):`,
        ...sections.map((s) => `  ${s.name}`),
      ].join('\n')
      const rule = `\n\n${'-'.repeat(80)}\n\n`
      this.emitFile({ type: 'asset', fileName: 'licences.txt', source: header + rule + sections.map((s) => s.body).join(rule) + '\n' })
    },
  }
}
