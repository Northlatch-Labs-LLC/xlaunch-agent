# Ship Prompt — The Professional Release Sweep (reusable)

Use this prompt to run any Xlaunch release end-to-end. It encodes the full train this harness proved on 0.3.0-beta.4 (and the Arena delivery). Paste it into a session operating on the `xlaunch-agent` checkout.

---

**Prompt begins**

Run the Xlaunch release train for `<VERSION>` (e.g. `0.3.0-beta.5`) as a gate-checked mission. Work in the recommended order; nothing irreversible happens without my explicit GO.

**0. Preconditions (verify, don't assume):**
- Clean tree on `main-release`; all intended feature commits landed BEFORE the version-bump commit.
- `export PATH="/Users/admin/.local/share/mise/installs/node/22.23.3/bin:/usr/local/bin:$PATH"` (node/pnpm/gh live there; pnpm is a native binary — if spawn ENOEXEC appears, fix the pnpm symlink, don't fight it).
- npm session logged in on MY terminal (publish is always mine — FINAL LAW: single tarball, my terminal, my auth, no trusted publisher, no tokens, no granular packages).

**1. Notes-to-diff:** walk `git log --oneline <last-tag>..HEAD`; author release notes as outcomes (Added/Changed/Fixed/Removed), every user-visible commit represented, every entry traceable.

**2. Version train:** `pnpm run release:xlaunch -- <VERSION>` (bump script edits manifests; if it dies at `pnpm install --lockfile-only`, run that manually with the PATH above and commit). One commit: bump + notes. Gate: `pnpm run typecheck` clean.

**3. Build + gates:** `pnpm run build:official` (the official profile is REQUIRED — a plain build fails the pack gate). Then `pnpm run test:gui` — must be green except documented pre-existing failures (currently: win32-dialog spec, `import.meta.resolve` seam — pre-existing, out of scope, note in handoff). Any NEW client packages in this release: confirm `tsconfig.base.json` source aliases exist (`pnpm run verify-tsconfig-paths`) and controllers declare `zod` if their generated schemas import it — both lessons are in workspace memory `arena-v1-delivery`.

**4. Pack:** `pnpm run release:pack -- --family xlaunch --out dist/npm-xlaunch` (note the doubled `--`), then `--family=vendor --out=dist/npm`, then `pnpm run release:pack-bundled-cli` in `apps/desktop` run `pnpm run payload` FIRST if pack-bundled-cli complains the closure is stale; npm-cache EACCES under sandbox = run with full access). The bundled tarball in `dist/npm-cli-bundled/` is THE npm artifact.

**5. DMG:** in `apps/desktop`: `pnpm run build:main && pnpm run dist && pnpm run dist:arm64` (x64 + arm64). sha256 everything into the notes.

**6. Drafts:** `gh release create xlaunch-v<VERSION> --draft` on BOTH `Northlatch-Labs-LLC/xlaunch-agent` AND the public mirror `Northlatch-Labs-LLC/xlaunch-agent-releases`, all four artifacts attached, sha256 in notes. Nothing published.

**7. STOP — my gates:** (a) I install + smoke the DMG (the behaviors this release claims); (b) I run the FINAL-LAW publish from my terminal: `cd dist/npm-cli-bundled && npm publish xlaunch-cli-<VERSION>.tgz --tag next --access public`. On my GO only: publish the drafts, push the tag, verify the npm landing (`npm view @xlaunch/harness dist-tags`), mirror live.

**8. Post:** record the release in workspace memory (what shipped, machine landmines cleared), reopen Unreleased notes, retro the process misses into the next train.

**Prompt ends**

---

## Why each step exists (evidence from this train)

| Step | The failure it prevents | Where it bit |
|---|---|---|
| Official-profile build | Pack gate rejects default-profile artifacts | 21:31 build passed, pack refused it |
| PATH export | mise-managed node invisible to hooks/builds | lefthook ENOEXEC, bump-script ENOEXEC |
| payload before pack-bundled-cli | Stale closure aborts the bundle | Teaching error at 21:33 |
| Source-alias verification | Typert analyzer OOM (unbounded program growth) | 40 min lost, subagent-diagnosed |
| Controller zod declaration | `require("zod")` breaks the whole jsdom boot | built-boot 2/2 → 0/2 → 2/2 |
| Both repos' drafts | Public mirror is what the website serves | Release convention memory |
| FINAL-LAW framing | No automation ever touches npm | Operator standing decision |
