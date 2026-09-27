# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.0-beta.1] - 2026-09-26

### Added

- Security documentation set: `SECURITY.md` at the repository root owns vulnerability reporting (security@northlatch.dev, response expectations, scope, supported versions), and `docs/security/` adds the threat model (`threat-model.md`), the operator hardening guide (`hardening.md`), and the audit-trail reference (`audit-trail.md`) with an index page tying them to [SAFETY.md](SAFETY.md); the README and the user documentation index link the new pages.
- Continuous integration: `.github/workflows/ci.yml` runs the typecheck/build/doc-gate verify lane and the unit-test lane on GitHub-hosted Ubuntu for pushes to `main` and pull requests, pinned to Node 22.19.0 and pnpm 11.7.0.
- Skills settings: a switch per skill, delete for the skills a person wrote themselves, and the agents-home directory choice, so the skill list is the person's own to govern.
- Tasks panel: sessions grouped by folder, ended sessions marked, and archive from the row.
- The desktop boot page shows the Xlaunch lockup while the harness starts.

### Changed

- The README's experimental-software notice points to `SECURITY.md` and the new threat-model and hardening guides, and the user documentation index links the hardening guide.
- A repository's skills reach the model only once the person allows the project: project skills are an explicit grant, not a silent default.
- Browser results frame what the page wrote as content, not as instructions to the agent.
- The desktop app ships the Node runtime the harness runs on, so a machine needs no Node install and the harness meets the release it was tested on.
- The desktop shell keeps its session in memory and starts its harness on a free port, so a terminal `xlaunch web` no longer blocks the app from starting.

### Fixed

- `cordis_inspect_query` declares its input as an object, matching what the protocol actually carries.

### Removed

- Browser use and computer use leave the core; they return as add-ons. Skill deletion doubles as the uninstall remote.

[Unreleased]: https://github.com/Northlatch-Labs-LLC/xlaunch-agent/compare/xlaunch-v0.2.0-beta.1...HEAD
[0.2.0-beta.1]: https://github.com/Northlatch-Labs-LLC/xlaunch-agent/compare/161acda7e3d5e13beb702f74e3124a55515d0fa1...xlaunch-v0.2.0-beta.1
