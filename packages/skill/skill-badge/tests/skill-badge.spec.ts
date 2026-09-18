import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { Context } from '@xlaunch/cordis'
import { describe, expect, it } from 'vitest'
import SkillRegistry from '@xlaunch/skill'
import * as SkillBadge from '@xlaunch/skill-badge'

describe('xlaunch-skill-badge', () => {
  it('registers and disposes the bundled badge skill', async () => {
    const ctx = new Context()
    await ctx.plugin(SkillRegistry)
    const fiber = await ctx.plugin(SkillBadge)
    const resourcePath = fileURLToPath(new URL('../assets/', import.meta.url))

    expect(await ctx.skills.list()).toEqual([{
      name: 'xlaunch-badge',
      description: 'Add the official “powered by xlaunch” badge to documents, pull requests, merge requests, and other content produced with Xlaunch. Use whenever creating a pull request or merge request. Also use when the user asks for a xlaunch badge, powered-by-xlaunch attribution, or a reusable xlaunch badge asset or snippet.',
      invocation: { modelInvocable: true, userInvocable: true },
      provider: 'xlaunch-badge',
      source: 'bundled',
      resourceBase: { kind: 'directory', path: resourcePath },
    }])
    const loaded = await ctx.skills.get('xlaunch-badge')
    expect(loaded?.content).toContain('Preserve the badge\'s 121×20 dimensions')
    expect(loaded?.resourceBase).toEqual({ kind: 'directory', path: resourcePath })

    await fiber.dispose()
    expect(await ctx.skills.list()).toEqual([])
  })

  it('ships the official 726×120 PNG unchanged', async () => {
    const image = await readFile(new URL('../assets/xlaunch-badge.png', import.meta.url))
    expect(image.readUInt32BE(16)).toBe(726)
    expect(image.readUInt32BE(20)).toBe(120)
    expect(createHash('sha256').update(image).digest('hex')).toBe(
      '694c8392e38d42783fe66ddca5277bbf093e1e2e8ad236860573ffea2948a265',
    )
  })
})
