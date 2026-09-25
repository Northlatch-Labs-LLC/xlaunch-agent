import { parameterSchemaSpecToJsonSchema } from '@xlaunch/tools'
import { describe, expect, it } from 'vitest'
import { INSPECT_QUERY_PARAMETERS } from '../src/index.ts'

describe('cordis_inspect_query wire schema', () => {
  it('declares input as an object so a model sends an object, not JSON text', () => {
    const schema = parameterSchemaSpecToJsonSchema(INSPECT_QUERY_PARAMETERS)
    expect(schema.properties.input).toMatchObject({ type: 'object', additionalProperties: true })
    expect(schema.required).not.toContain('input')
  })
})
