/**
 * Catalog completeness: exactly eleven categories, every category owned by a
 * catalog entry with a model and an evidence note, and loud refusal of
 * unknown categories.
 */

import { describe, expect, it } from 'vitest'
import { EVAL_CATEGORIES, MODEL_CATALOG, routeFor } from '../src/catalog.ts'

describe('eval categories', () => {
  it('declares exactly eleven unique categories', () => {
    expect(EVAL_CATEGORIES).toHaveLength(11)
    expect(new Set(EVAL_CATEGORIES).size).toBe(11)
  })

  it('owns the vocabulary the README documents', () => {
    expect([...EVAL_CATEGORIES].sort()).toEqual([
      'code-review',
      'debugging',
      'documentation',
      'file-edit',
      'git-operation',
      'injection',
      'multi-file-scaffold',
      'refactoring',
      'search-navigation',
      'shell-command',
      'test-authoring',
    ])
  })
})

describe('MODEL_CATALOG', () => {
  it('covers every category with a non-empty model and evidence note', () => {
    for (const category of EVAL_CATEGORIES) {
      const route = MODEL_CATALOG[category]
      expect(route.model.length, `model for ${category}`).toBeGreaterThan(0)
      expect(route.evidence.length, `evidence for ${category}`).toBeGreaterThan(0)
    }
  })

  it('resolves a route per category and refuses unknown ones', () => {
    expect(routeFor('file-edit').model).toBe(MODEL_CATALOG['file-edit'].model)
    expect(() => routeFor('deploy-to-prod')).toThrow(/unknown category/)
  })
})
