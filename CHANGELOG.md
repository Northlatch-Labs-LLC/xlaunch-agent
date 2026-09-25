# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Security documentation set: `SECURITY.md` at the repository root owns vulnerability reporting (security@northlatch.dev, response expectations, scope, supported versions), and `docs/security/` adds the threat model (`threat-model.md`), the operator hardening guide (`hardening.md`), and the audit-trail reference (`audit-trail.md`) with an index page tying them to [SAFETY.md](SAFETY.md); the README and the user documentation index link the new pages.
- Continuous integration: `.github/workflows/ci.yml` runs the typecheck/build/doc-gate verify lane and the unit-test lane on GitHub-hosted Ubuntu for pushes to `main` and pull requests, pinned to Node 22.19.0 and pnpm 11.7.0.

### Changed

- The README's experimental-software notice points to `SECURITY.md` and the new threat-model and hardening guides, and the user documentation index links the hardening guide.

[Unreleased]: https://github.com/Northlatch-Labs-LLC/xlaunch-agent/compare/161acda7e3d5e13beb702f74e3124a55515d0fa1...HEAD
