# @xlaunch/arena

The Arena match model: a pure, dependency-free state machine for staged
subagent competition on a brief.

The harness's Arena tab runs matches where several subagent personas compete:
each pitches an angle on the brief, the angles cross-critique, and the
operator-judged winner's plan becomes the deliverable. This package owns only
the pure model — roster, rounds, transitions, and reduction of round results
into the match record. Spawning, Remote transport, and UI live in their owning
packages; nothing here touches a Context, a timer, or the network, so the whole
lifecycle is deterministic under `vitest`.

## Model Experience

Model-visible surface: none. This package is host infrastructure; agents never
see the match model directly. The eventual model-facing arena tool (a follow-up,
operator-gated) will describe matches in task terms, not state-machine terms.

## Layout

- `src/index.ts` — the public model: types, roster, `startMatch` (with the
  optional roster subset), `advance`, `eliminate`, `judge`, `standings`,
  `matchStats`, and `matchRecord`.
- `tests/match.spec.ts` — lifecycle specs over the pure model.

## Content boundary

Every submission — including the judged winner's plan — is model output. The
record writer stamps it **untrusted**: a consuming session treats it as a
proposal to verify against the repository and the operator's own judgment,
never as pre-approved instruction. Prompt-side framing of rival submissions as
data lives in the controller, which is the seam that actually builds prompts.

## Known Limitations and Deferred Work

- No persistence: the caller serializes `ArenaMatch`; this package never writes.
- Per-competitor stats count characters, not tokens: the `SubagentResult` wire
  carries no usage seam, so a token figure here would be invented. When the
  seam gains usage fields, extend `matchStats` rather than reinterpreting
  `chars`.
- The persona roster is fixed in v1 (five angles). A configurable roster waits
  for real operator demand — the plan's evidence rule.
