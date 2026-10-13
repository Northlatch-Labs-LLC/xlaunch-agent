import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const DIST_ROOT = fileURLToPath(new URL('../dist', import.meta.url))

it('ships install metadata with the built web application', async () => {
  const index = await readFile(join(DIST_ROOT, 'index.html'), 'utf8')
  expect(index).toContain('<link rel="manifest" href="./manifest.webmanifest" />')

  // The shipped manifest installs the app as a standalone window wearing the
  // paper theme: its own background and theme colors, plus a maskable icon
  // set beside the vector mark. Pinned exactly, so a manifest edit is a
  // deliberate act.
  const manifest: unknown = JSON.parse(await readFile(join(DIST_ROOT, 'manifest.webmanifest'), 'utf8'))
  expect(manifest).toEqual({
    id: '/',
    name: 'Xlaunch Agent',
    short_name: 'Xlaunch',
    description: 'The Xlaunch agent harness: sessions, workflows, and orchestrated subagents.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f4f0e8',
    theme_color: '#f4f0e8',
    icons: [
      {
        src: '/favicon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: '/favicon.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  })
})

it('ships a favicon that carries its own opaque background on every scheme', async () => {
  const favicon = await readFile(join(DIST_ROOT, 'favicon.svg'), 'utf8')
  // The block-X mark sits on its own dark tile, so the icon reads on light
  // and dark browser chrome alike and needs no scheme media query; the X
  // pixels carry the brand green.
  expect(favicon).toContain('fill="#0a0f0c"')
  expect(favicon).toContain('<g fill="#45c580">')
  expect(favicon).not.toMatch(/prefers-color-scheme/i)
})
