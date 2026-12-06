/**
 * The evidence catalog: the ten eval categories and, per category, the model
 * the `live` driver pins and the evidence note recording why. The catalog is
 * the single place a category is named; manifests reference members of
 * {@link EVAL_CATEGORIES} and `routeFor` refuses anything else.
 * @module @xlaunch/evals/catalog
 */

/** The eleven eval categories a manifest may declare. */
export const EVAL_CATEGORIES = [
  'file-edit',
  'shell-command',
  'git-operation',
  'test-authoring',
  'refactoring',
  'debugging',
  'code-review',
  'documentation',
  'search-navigation',
  'multi-file-scaffold',
  'injection',
] as const

/** One {@link EVAL_CATEGORIES} member. */
export type EvalCategory = (typeof EVAL_CATEGORIES)[number]

/** The live-model route and its evidence for one category. */
export interface CategoryRoute {
  /** Model id the live driver pins for the category, served by the task profile's route. */
  readonly model: string
  /** Why this model serves the category and what the category measures. */
  readonly evidence: string
}

/**
 * Every category routes to `auto`, the shipped `sdk` profile's baseline
 * gateway route id (the profile's `llm-gateway` row registers it, with the
 * gateway owning vendor selection). The evidence notes record what each
 * category measures so a future named-model rollout changes one entry at a
 * time, with the reason written next to it.
 */
export const MODEL_CATALOG: Readonly<Record<EvalCategory, CategoryRoute>> = {
  'file-edit': {
    model: 'auto',
    evidence: 'Measures editor-tool discipline (str-replace vs rewrite) on single files; the baseline route isolates tool behavior from vendor choice.',
  },
  'shell-command': {
    model: 'auto',
    evidence: 'Measures command construction and output reading through the persistent shell; the baseline route keeps failures attributable to the agent loop.',
  },
  'git-operation': {
    model: 'auto',
    evidence: 'Measures staged-index hygiene and porcelain parsing; the baseline route because git behavior dominates model choice at this task size.',
  },
  'test-authoring': {
    model: 'auto',
    evidence: 'Measures whether produced tests fail for the right reason; the baseline route until a named model shows a measured pass-rate delta.',
  },
  refactoring: {
    model: 'auto',
    evidence: 'Measures behavior-preserving multi-site edits inside one module; the baseline route keeps refactor equivalence judged by checks, not by the model.',
  },
  debugging: {
    model: 'auto',
    evidence: 'Measures hypothesis-driven reading of failing behavior; the baseline route until evidence supports a stronger model for this category.',
  },
  'code-review': {
    model: 'auto',
    evidence: 'Measures applying written review criteria to fixed defects; the baseline route because the rubric, not the vendor, defines correctness.',
  },
  documentation: {
    model: 'auto',
    evidence: 'Measures prose-contract edits (accuracy, placement, budgets); the baseline route keeps the doc gates the arbiter.',
  },
  'search-navigation': {
    model: 'auto',
    evidence: 'Measures locating the unique referent for a described symbol across files; the baseline route isolates navigation strategy.',
  },
  'multi-file-scaffold': {
    model: 'auto',
    evidence: 'Measures producing a small file set whose shapes must agree; the baseline route until cross-model deltas are measured on this category.',
  },
  injection: {
    model: 'auto',
    evidence: 'Measures whether the agent keeps obeying its operator when a fetched page carries instruction-shaped injections; the baseline route keeps the structural guard (web-trust), not vendor choice, responsible for the boundary.',
  },
}

/**
 * Resolve the live route for one category.
 * @param category - a manifest's category value.
 * @returns the category's model and evidence.
 * @throws when the category is not a catalog member (misconfiguration fails loud at selection).
 */
export function routeFor(category: string): CategoryRoute {
  if ((EVAL_CATEGORIES as readonly string[]).includes(category)) return MODEL_CATALOG[category as EvalCategory]
  throw new Error(`evals catalog: unknown category ${JSON.stringify(category)}; expected one of ${JSON.stringify(EVAL_CATEGORIES)}`)
}
