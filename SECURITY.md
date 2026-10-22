# Security Policy

Xlaunch is commercial software of Northlatch Labs LLC. A full internal security audit completed **2026-10-21** (four specialist lanes: host security, Electron/client, dependency, and reliability review); its HIGH finding was remediated and all MEDIUM findings are fixed or recorded — see the repository history from commit `4b0e2bd` and the dependency/static gates in `.github/workflows/security-gate.yml`. [SAFETY.md](SAFETY.md) carries the standing safety notice for running an agent that executes tools on your machine.

## Reporting a vulnerability

Report suspected vulnerabilities privately to **security@northlatch.dev** (Northlatch Labs LLC). Do not open a public GitHub issue for a vulnerability.

Include what you ran, the version or commit, the platform, and the minimal steps or proof-of-concept. Please do not test against accounts, data, or machines you do not own.

## What to expect

- Acknowledgement within **5 business days**.
- A triage decision (accepted, needs-more-info, or declined with reasoning) within **30 days**.
- Credit in the fix release notes if you want it; tell us the name or handle to use.

We do not currently operate a paid bug bounty; reports are best-effort coordinated disclosures.

## Scope

In scope: the `@xlaunch/*` packages in this repository, the shipped `xlaunch` CLI and Web UI compositions, and the sandbox, approval, credential-storage, and settings mechanisms when used as documented.

Out of scope: the Xlaunch Gateway service (report to the same address; handling differs), vulnerabilities requiring physical access or a malicious operator already running arbitrary code on the host, and social engineering of model output that the [documented approval and sandbox controls](docs/security/threat-model.md) already describe as trust boundaries rather than guarantees.

## Supported versions

The latest published release (0.3.0-beta.4 and later, npm dist-tag `next` and GitHub releases) receives security fixes. Legacy versions (≤ 0.3.0-beta.3) are deprecated on npm and receive best-effort attention only. Xlaunch moves fast between releases; upgrade before reporting.
