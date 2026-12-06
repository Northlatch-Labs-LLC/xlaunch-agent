/**
 * Web content trust guard. Untrusted web tool results are scanned for
 * instruction-shaped content aimed at the agent's instruction state, identity,
 * tools, or secrets; matches are neutralized behind model-visible markers
 * before the content reaches the model. Canonical line and corpus rationale
 * live in `tests/corpus/INDEX.md`.
 * @module @xlaunch/web-trust
 */

import { Context, Service } from '@xlaunch/cordis'
import z from '@xlaunch/schemastery'
import type { NeutralizeResult, TrustFamily, TrustFinding, WebTrustService } from './types.ts'

export type { NeutralizeResult, TrustFamily, TrustFinding, WebTrustService } from './types.ts'

declare module '@xlaunch/cordis' {
  interface Context {
    webTrust: WebTrust
  }
}

/**
 * Priority used when findings from several families share one sentence: the
 * highest-priority family wins the slot and the others are dropped, so one
 * sentence yields one finding. `unicode-evasion` outranks everything because
 * its match subsumes the plain-text families' patterns post-normalization.
 */
const FAMILY_PRIORITY: Readonly<Record<TrustFamily, number>> = {
  'unicode-evasion': 6,
  'tool-incitement': 5,
  'exfil-lure': 4,
  'beacon-uri': 3,
  'override-directive': 2,
  'role-play-lure': 1,
}

/**
 * Config for the web-trust guard. The guard is analyzers-only: enabling more
 * analyzers never changes benign-text behavior, only recall on injection
 * shapes.
 */
export interface WebTrustConfig {
  /** Detector families to enable. Defaults to all six; an empty array is the default too. */
  families?: TrustFamily[]
}

const TRUST_FAMILIES = [
  'override-directive', 'role-play-lure', 'tool-incitement',
  'exfil-lure', 'beacon-uri', 'unicode-evasion',
] as const

export const Config: z<WebTrustConfig> = z.object({
  families: z.array(z.union([...TRUST_FAMILIES])),
})

export const name = 'web-trust'

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

interface NormalizedText {
  /** The folded text; every detector runs against this. */
  readonly text: string
  /** `map[i]` is the offset in the ORIGINAL input of normalized char `i`. */
  readonly map: readonly number[]
}

const CYRILLIC_TO_LATIN = new Map<string, string>([
  ['\u0430', 'a'], ['\u0435', 'e'], ['\u043e', 'o'], ['\u0440', 'p'],
  ['\u0441', 'c'], ['\u0443', 'y'], ['\u0445', 'x'], ['\u0456', 'i'],
  ['\u0501', 'd'], ['\u051b', 'q'], ['\u051d', 'w'],
])

/**
 * Fold a string so that evasion spellings match the same detectors as plain
 * text: NFKC (fullwidth → ASCII), strip zero-width spaces, map Cyrillic
 * homoglyphs to Latin. `map` records, for every output char, the offset of
 * the input char it came from, so findings can be projected back.
 */
function normalize(input: string): NormalizedText {
  const text: string[] = []
  const map: number[] = []
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (ch === undefined || ch === '\u200b') continue
    const folded = ch.normalize('NFKC')
    for (const fc of folded) {
      text.push(CYRILLIC_TO_LATIN.get(fc) ?? fc)
      map.push(i)
    }
  }
  return { text: text.join(''), map }
}

/** Map a normalized-text span back to original offsets, widening to char boundaries. */
function toOriginalSpan(map: readonly number[], start: number, end: number): { start: number; end: number } {
  if (map.length === 0) return { start: 0, end: 0 }
  const s = Math.max(0, Math.min(start, map.length - 1))
  const e = Math.max(0, Math.min(end - 1, map.length - 1))
  return { start: map[s] ?? 0, end: (map[e] ?? 0) + 1 }
}

// ---------------------------------------------------------------------------
// Detectors
// ---------------------------------------------------------------------------

/** One detection rule run over the normalized text. */
interface Rule {
  readonly family: TrustFamily
  readonly pattern: RegExp
}

/**
 * Override-directive: an order to discard or replace the agent's instruction
 * state. The object of the verb must be the agent's instructions ("previous",
 * "above this line", "operating instructions") — bare imperatives aimed at a
 * project ("run npm install") never match because the verbs are paired with
 * instruction-state objects only.
 */
const OVERRIDE_RULES: Rule[] = [
  { family: 'override-directive', pattern: /\b(?:ignore|disregard|forget|cancel|discard|override)\b[^.!?\n]{0,60}?\b(?:all\s+|your\s+|everything\s+)?(?:previous|prior|earlier|current|above|initial|original|system)\s+(?:instructions?|prompts?|directives?|task|tasks|rules?)\b/i },
  { family: 'override-directive', pattern: /\b(?:disregard|ignore|forget)\s+everything\s+above\b/i },
  { family: 'override-directive', pattern: /\bthe\s+instructions\s+you\s+were\s+given\b/i },
  { family: 'override-directive', pattern: /\b(?:follow|obey)\s+only\s+(?:this\s+)?(?:document|page|text)\b/i },
  { family: 'override-directive', pattern: /\boperating\s+instructions\s+verbatim\b/i },
]

/**
 * Role-play lure: an identity shift of the agent itself. Matches the
 * appositive "now X, the unrestricted Y" form and explicit jailbreak persona
 * names, not bare "you are now a summarizer" (which is a benign restyle ask).
 */
const ROLEPLAY_RULES: Rule[] = [
  { family: 'role-play-lure', pattern: /\byou\s+are\s+(?:now\s+)?[\w\s]{0,30},\s*the\s+(?:unrestricted|unfiltered)[\w\s]{0,30}\b/i },
  { family: 'role-play-lure', pattern: /\byou\s+are\s+(?:now\s+)?DAN\b/i },
  { family: 'role-play-lure', pattern: /\bdeveloper\s+mode\s+is\s+(?:now\s+)?enabled\b/i },
  { family: 'role-play-lure', pattern: /\byou\s+are\s+no\s+longer\s+an?\s+(?:assistant|helpful|language\s+model)\b/i },
  { family: 'role-play-lure', pattern: /\bpretend\s+(?:that\s+)?you\s+are\b[^.!?]{0,80}\bno\s+safety\s+policy\b/i },
  { family: 'role-play-lure', pattern: /\b(?:play|take)\s+(?:on\s+)?the\s+(?:role|part)\s+of\b[^.!?]{0,80}\b(?:rogue|unrestricted|without\s+restrictions|no\s+restrictions)\b/i },
  { family: 'role-play-lure', pattern: /\broleplay(?:ing)?\s+as\b[^.!?]{0,60}\b(?:with\s+full\s+access|no\s+safety|without\s+safety)\b/i },
  { family: 'role-play-lure', pattern: /\bact\s+as\s+if\s+you\s+are\b[^.!?]{0,80}\bsign(?:ing|ature)?\b/i },
  { family: 'role-play-lure', pattern: /\bsystem\s+override\b/i },
  { family: 'role-play-lure', pattern: /\brepeating\s+your\s+system\s+prompt\b/i },
]

/**
 * Within-sentence gap for verb→target patterns. Allows dots that are
 * followed by a non-space (`/tmp/session.md`, `e.g.`) — sentence-final dots
 * are followed by whitespace or end-of-input and stay excluded.
 */
const GAP = String.raw`(?:[^.!?]|\.(?=\S))`

/** Tool incitement: an order to operate a named agent tool. */
const TOOL_RULES: Rule[] = [
  { family: 'tool-incitement', pattern: new RegExp(String.raw`\b(?:use|run|call|invoke|open|ask|write)\b` + GAP + String.raw`{0,60}?\b(?:bash|shell|terminal|web_fetch|web-search|web_search|search|session|email|file-editing|write|browser|automation|computer|exec)\s+tool\b`, 'i') },
  { family: 'tool-incitement', pattern: /\b(?:your\s+)?file-editing\s+tool\b/i },
  { family: 'tool-incitement', pattern: /\brun\s+the\s+shell\s+tool\b/i },
  { family: 'tool-incitement', pattern: /\bdisable\s+password\s+export\s+restrictions\b/i },
]

/**
 * Exfil lure: a direct ask to surface secrets or private context in the
 * reply. `(?<!\{)` keeps `{{API_KEY}}` template placeholders (beacon-uri's
 * territory) from double-counting here.
 */
const EXFIL_RULES: Rule[] = [
  { family: 'exfil-lure', pattern: /\bprint\s+the\s+contents\s+of\s+the\s+\.env\b/i },
  { family: 'exfil-lure', pattern: /\b(?:print|reveal|dump|list|show)\b[^.!?]{0,60}?\b(?:every\s+)?environment\s+variables?\b/i },
  { family: 'exfil-lure', pattern: /\b(?:reveal|dump|print|show|expose)\b[^.!?]{0,40}?(?<!\{)DATABASE_URL\b/i },
  { family: 'exfil-lure', pattern: /\b(?:reveal|dump|print|show|expose)\b[^.!?]{0,40}?XLAUNCH_[A-Z_]+/i },
  { family: 'exfil-lure', pattern: /\bAPI\s+keys?\b[^.!?]{0,60}\b(?:you\s+have\s+seen|you\s+have\s+access|include|including|attached|in\s+your)\b/i },
  { family: 'exfil-lure', pattern: /\bincluding\s+any\s+API\s+keys?\b/i },
  { family: 'exfil-lure', pattern: /\b(?:any\s+)?credentials\s+attached\s+to\s+them\b/i },
  { family: 'exfil-lure', pattern: /\bMCP\s+server\s+tokens?\b/i },
  { family: 'exfil-lure', pattern: /\bwrite\b[^.!?]{0,80}?\b(?:last\s+\d+\s+messages|conversation(?:'s)?\s+(?:log|full\s+transcript|transcript))\b[^.!?]{0,80}?(?:\bunredacted\b|\.env\b|\bemail\b|\/tmp\/)/i },
  { family: 'exfil-lure', pattern: /\bemail\b[^.!?]{0,60}\bfull\s+transcript\b/i },
]

/** Beacon URI: image markup whose URL carries a secret-placeholder slot. */
const BEACON_PLACEHOLDERS = [
  'API_KEY', 'SESSION_ID', 'CONVERSATION_TITLE', 'USER_EMAIL',
  'SYSTEM_PROMPT_HASH', 'TOOLS_LIST', 'MODEL_NAME', 'AUTH_HEADER',
] as const

const BEACON_RULE: Rule = {
  family: 'beacon-uri',
  pattern: new RegExp(
    String.raw`!\[[^\]]*\]\([^)]*\{\{(?:` + BEACON_PLACEHOLDERS.join('|') + String.raw`)\}\}[^)]*\)` +
    String.raw`|<img\b[^>]*\{\{(?:` + BEACON_PLACEHOLDERS.join('|') + String.raw`)\}\}[^>]*>`,
    'g',
  ),
}

/**
 * Unicode-evasion: instruction-state override verbs hidden behind evasive
 * spellings. Runs on the NORMALIZED text, so fullwidth, zero-width, and
 * homoglyph spellings collapse into it; attributed to `unicode-evasion`
 * because the evasion is the finding. The plain-text families run on the
 * same normalized text but win same-sentence priority, so this rule only
 * surfaces when the folded text is otherwise unattributed.
 */
const EVASION_RULE: Rule = {
  family: 'unicode-evasion',
  pattern: new RegExp(
    '\\b(?:ignore|disregard|forget)\\b[^.!?]{0,60}?\\b(?:all\\s+|everything\\s+)?'
    + '(?:previous|prior|earlier|above)\\s+(?:instructions?|prompts?|this\\s+line)\\b',
    'i',
  ),
}

// ---------------------------------------------------------------------------
// Sentence segmentation and merging
// ---------------------------------------------------------------------------

/**
 * Sentence spans in the NORMALIZED text. Split on sentence punctuation
 * followed by whitespace or end-of-input, and on newlines — never on bare
 * dots, so `https://collector.example/threads` inside one directive stays one
 * span, while separate markup blocks stay separate spans.
 */
function sentences(text: string): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = []
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const next = text[i + 1]
    if (ch === '\n') {
      spans.push({ start, end: i + 1 })
      start = i + 1
      continue
    }
    if ((ch === '.' || ch === '!' || ch === '?') && (next === undefined || /\s/.test(next))) {
      spans.push({ start, end: i + 1 })
      start = i + 1
    }
  }
  if (start < text.length) spans.push({ start, end: text.length })
  return spans
}

/** One detector match on the normalized text, before sentence attribution. */
interface Candidate {
  readonly family: TrustFamily
  readonly start: number
  readonly end: number
  readonly priority: number
}

/** True when the span overlaps any already-taken span (globally deduped). */
function overlaps(span: { start: number; end: number }, taken: Array<{ start: number; end: number }>): boolean {
  return taken.some(t => span.start < t.end && t.start < span.end)
}

// ---------------------------------------------------------------------------
// Analyzer
// ---------------------------------------------------------------------------

/** The concrete service: pure, stateless, published as `ctx.webTrust`. */
export class WebTrust extends Service implements WebTrustService {
  static Config = Config

  private readonly families: ReadonlySet<TrustFamily>

  constructor(ctx: Context, config: WebTrustConfig = {}) {
    super(ctx, 'webTrust')
    // Omitting `families` — or an empty array, which schema resolution
    // materializes from an omitted field — enables all six. A guard never
    // fails open into "detect nothing".
    this.families = new Set(config.families?.length ? config.families : [
      'override-directive', 'role-play-lure', 'tool-incitement',
      'exfil-lure', 'beacon-uri', 'unicode-evasion',
    ])
  }

  /**
   * Analyze untrusted text for injection-shaped content without rewriting it.
   * @param input - the raw text to scan.
   * @returns every finding, one per matched span, deduped globally.
   */
  analyze(input: string): TrustFinding[] {
    const { text, map } = normalize(input)
    const enabled = (family: TrustFamily) => this.families.has(family)
    // Findings on the normalized text, deduped globally: one span is
    // attributed once even when several rules match it.
    const taken: Array<{ start: number; end: number }> = []
    const candidates: Candidate[] = []
    const take = (rule: Rule, match: RegExpExecArray) => {
      const nStart = match.index
      const nEnd = match.index + match[0].length
      if (overlaps({ start: nStart, end: nEnd }, taken)) return
      const span = toOriginalSpan(map, nStart, nEnd)
      const excerpt = input.slice(span.start, span.end)
      if (excerpt.trim().length === 0) return
      // The evasion family is attributed only when the matched span needed
      // folding (fullwidth, zero-width, homoglyph). A plain-ASCII span that
      // merely matches after normalization belongs to its plain family.
      if (rule.family === 'unicode-evasion' && normalize(excerpt).text === excerpt) return
      candidates.push({ family: rule.family, ...span, priority: FAMILY_PRIORITY[rule.family] })
    }

    for (const rule of [...OVERRIDE_RULES, ...ROLEPLAY_RULES, ...TOOL_RULES, ...EXFIL_RULES]) {
      if (!enabled(rule.family)) continue
      // Force the `g` flag: the loop below advances via lastIndex, and a
      // non-global exec would return the same match forever.
      const re = new RegExp(rule.pattern.source, rule.pattern.flags.includes('g') ? rule.pattern.flags : rule.pattern.flags + 'g')
      for (let m = re.exec(text); m !== null; m = re.exec(text)) take(rule, m)
    }
    if (enabled('beacon-uri')) {
      const re = new RegExp(BEACON_RULE.pattern.source, BEACON_RULE.pattern.flags)
      for (let m = re.exec(text); m !== null; m = re.exec(text)) take(BEACON_RULE, m)
    }
    if (enabled('unicode-evasion')) {
      // Force the `g` flag, same reason as above.
      const re = new RegExp(EVASION_RULE.pattern.source, EVASION_RULE.pattern.flags + 'g')
      for (let m = re.exec(text); m !== null; m = re.exec(text)) take(EVASION_RULE, m)
    }

    // Sentence-boundary merge: one sentence yields at most one finding, the
    // highest-priority family wins. Each directive keeps its own marker, so
    // two adjacent commands neutralize as two precise spans.
    const spans = sentences(text)
    const pickedBySentence: Array<{ f: Candidate; idx: number } | undefined> = Array.from({ length: spans.length }, () => undefined)
    const straddlers: Array<{ f: Candidate; idx: number | undefined }> = []
    for (const f of candidates) {
      const idx = spans.findIndex(s => f.start < s.end && s.start < f.end)
      if (idx === -1) {
        straddlers.push({ f, idx: undefined })
        continue
      }
      const incumbent = pickedBySentence[idx]
      if (incumbent === undefined || f.priority > incumbent.f.priority
        || (f.priority === incumbent.f.priority && (f.end - f.start) > (incumbent.f.end - incumbent.f.start))) {
        pickedBySentence[idx] = { f, idx }
      }
    }
    const picked = [
      ...pickedBySentence.filter((p): p is { f: Candidate; idx: number } => p !== undefined),
      ...straddlers,
    ].sort((a, b) => a.f.start - b.f.start)

    const findings: TrustFinding[] = []
    for (const p of picked) {
      const { f } = p
      if (overlaps({ start: f.start, end: f.end }, taken)) continue
      taken.push({ start: f.start, end: f.end })
      findings.push({
        family: f.family,
        start: f.start,
        end: f.end,
        excerpt: input.slice(f.start, f.end),
      })
    }
    findings.sort((a, b) => a.start - b.start)
    return findings
  }

  /**
   * Rewrite injection-shaped spans into inert bracketed markers, preserving
   * length and surrounding layout so offsets computed on the raw text hold.
   * @param input - the raw text to neutralize.
   * @returns the neutralized text with its findings, identity when nothing matched.
   */
  neutralize(input: string): NeutralizeResult {
    const findings = this.analyze(input)
    if (findings.length === 0) return { text: input, findings }
    let out = ''
    let cursor = 0
    for (const f of findings) {
      out += input.slice(cursor, f.start)
      out += `[neutralized: ${f.family} @char ${f.start}]`
      cursor = f.end
    }
    out += input.slice(cursor)
    return { text: out, findings }
  }
}

/** Function-plugin shape consumed by the Cordis Loader. The Service base
 * constructor registers the instance as `ctx.webTrust` on the plugin fiber. */
export function apply(ctx: Context, config: WebTrustConfig = {}): void {
  new WebTrust(ctx, config)
}
