# Mission: security-audit

**Objective:** Perform a comprehensive security scan of the current workspace to identify secrets, dangerous sinks, vulnerable dependencies, and insecure patterns.
**Operator:** Northlatch Labs · **Value:** Proactive risk mitigation and security posture hardening.
**Success criteria:**
1. A completed `vulnerability_report_raw.md` containing all findings with file paths, line numbers, severity, and snippets.
2. The report is successfully delivered to the parent agent.
**Constraints:** No fixes allowed. No internet-dependent tools. Use `grep`, `find`, and `read`.
**Assumptions:** The codebase contains potential security flaws that can be detected via static analysis.
**Budget:** ≤ 15 steps · ~30m · ≤ 1M tokens — hard stop at 2x overage

## Steps

| # | Step | Owner | Depends on | Deliverable contract | Gate | Risk / rollback |
|---|------|-------|------------|----------------------|------|-----------------|
| 1 | Scout for secrets (API keys, tokens, passwords) | scout | — | List of potential secrets in `journal.md` | grep findings match pattern | None |
| 2 | Search for dangerous sinks (eval, innerHTML, etc.) | scout | 1 | List of sink usages in `journal.md` | grep findings match pattern | None |
| 3 | Check dependencies for vulnerabilities | scout | 2 | List of vulnerable packages in `journal.md` | `pnpm audit` or `package.json` inspection | None |
| 4 | Identify insecure patterns (exec, CSRF, etc.) | scout | 3 | List of insecure patterns in `journal.md` | grep findings match pattern | None |
| 5 | Compile findings into `vulnerability_report_raw.md` | architect | 4 | A valid markdown report in the mission dir | File existence and format validation | None |
| 6 | Send report to parent agent | architect | 5 | `send_message` confirmation | Parent receipt | None |

## Out of scope
- Remediating any discovered vulnerabilities.
- Running dynamic analysis or penetration testing.
- Scanning external third-party hosted services.
