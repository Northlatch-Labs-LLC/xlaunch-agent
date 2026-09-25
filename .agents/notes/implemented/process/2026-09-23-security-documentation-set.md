# Agent Note: Security documentation set

Status: implemented

## Problem

The repository ships real enforcement mechanisms — sandbox modes with reported enforcement, fail-closed approval, credential references, a loopback web server with composition-owned authentication — but no document answers "what is the security posture?" A reader had to assemble it from [SAFETY.md](../../../../SAFETY.md), which states limits and advice but names no mechanism, and from subsystem pages that each own one control without the map. A market-facing harness also lacks the first artifact any security reviewer asks for: where do I report a vulnerability, and what is in scope.

## Decision

Three documents and a reporting policy, each in its tier: [SECURITY.md](../../../../SECURITY.md) at the root owns vulnerability reporting (address, expectations, scope, supported versions); [docs/security/threat-model.md](../../../../docs/security/threat-model.md) owns trust boundaries, assets, the control-to-threat table, and the non-goals; [docs/security/hardening.md](../../../../docs/security/hardening.md) owns operator-facing least-privilege configuration, and [docs/security/audit-trail.md](../../../../docs/security/audit-trail.md) owns what the session log records about security-relevant actions. The threat model names live mechanisms and links the owning subsystem page for every control — it never restates a subsystem contract, per the one-home-per-fact rule.

The reporting address is security@northlatch.dev with best-effort coordinated disclosure; the repository carries no paid bounty and no private VRT portal, so the policy says what a reporter gets and does not promise what no process backs.

## Alternatives considered

- **Fold everything into SAFETY.md.** Rejected: SAFETY.md is the pre-run notice read once, while reporting policy, threat model, and hardening serve different readers (reporter, reviewer, operator) at different moments; one file would either balloon past its job or starve one audience.
- **A subsystem page per control instead of a security folder.** Rejected: the controls already have their pages; what is missing is the cross-control map, and [subsystems/](../../../../docs/subsystems/README.md) is per-subsystem by contract.
- **Defer until a professional audit.** Rejected: the audit-pending state is precisely why the documents name non-goals and link [SAFETY.md](../../../../SAFETY.md) as the summary of last resort; absence of an audit is not absence of a describable posture.

## Consequences

Security review now has a single entry point, and every control claim in the new pages resolves to a subsystem page a generator or gate can hold honest. The cost: the set is hand-maintained prose, so a mechanism change that alters a security-relevant contract must update the linked page and can silently stale the threat-model row that cites it — mitigated only by review discipline, not a gate. The reporting address depends on Northlatch actually monitoring that inbox; if it changes, [SECURITY.md](../../../../SECURITY.md) is the one file to update.
