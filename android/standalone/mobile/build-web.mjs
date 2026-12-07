import { build } from 'esbuild'
import { mkdir, copyFile, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import {copySkinAssets} from '../../../skin-assets.mjs'
const directory = path.dirname(fileURLToPath(import.meta.url))
const output = path.join(directory, 'native/app/src/main/assets/web')
const deps = path.resolve(directory, '../node_modules')
await mkdir(output, { recursive: true })
await build({
  entryPoints: [path.join(directory, 'web/app.tsx')],
  bundle: true,
  minify: true,
  target: ['chrome90'],
  outfile: path.join(output, 'app.js'),
  jsx: 'automatic',
  nodePaths: [deps],
  // A shared component lives outside this package. Bundle one React instance.
  alias: { react: path.join(deps, 'react'), 'react-dom': path.join(deps, 'react-dom') },
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.css': 'css' },
  external: ['bindai-*.png'],
})
await copyFile(path.join(directory, 'web/index.html'), path.join(output, 'index.html'))
for (const file of await readdir(path.join(directory, 'web/art'))) {
  if (/\.(png|webp|jpg)$/.test(file)) await copyFile(path.join(directory, 'web/art', file), path.join(output, file))
}
console.log('Bundled offline Android interface:', output)
await copySkinAssets(output)
