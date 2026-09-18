#!/usr/bin/env node

import { Context } from '@xlaunch/cordis'
import { pathToFileURL } from 'node:url'
import Loader from '@xlaunch/cordis-plugin-loader'

const ctx = new Context()
ctx.baseUrl = pathToFileURL(process.cwd()).href + '/'

await ctx.plugin(Loader)
await ctx.loader.create({
  name: '@xlaunch/cordis-plugin-include',
  config: {
    path: './cordis.yml',
  },
})
