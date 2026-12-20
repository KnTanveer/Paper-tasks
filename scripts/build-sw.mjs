import { readFile, writeFile } from 'node:fs/promises'

// Write the service worker with the hashed build files in its precache list.
// Vite copies public/sw.js as a template; this replaces the shell list so the
// app works offline after the first visit, without a second online load.
const html = await readFile('dist/client/index.html', 'utf8')
const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1])
const shell = [
  '/',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
  ...new Set(assets),
]
const template = await readFile('public/sw.js', 'utf8')
const sw = template.replace(/const SHELL = \[[^\]]*\]/, `const SHELL = ${JSON.stringify(shell, null, 2)}`)
if (sw === template) throw new Error('Could not inject the precache list into sw.js')
await writeFile('dist/client/sw.js', sw)
console.log(`Service worker precaches ${shell.length} files: ${assets.join(', ')}`)
