# Security Policy

Xlaunch is experimental developer-preview software and has not undergone a security audit; see [SAFETY.md](SAFETY.md) for the standing safety notice before running it.

## Reporting a vulnerability

Report suspected vulnerabilities privately to **security@northlatch.dev**. Do not open a public GitHub issue for a vulnerability.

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

Only the latest published release receives security fixes. Xlaunch moves fast between releases; upgrade before reporting.
