# Agent Note: LLM Wiki first landing — raw/ immutability as a tools/pre-execute policy

Status: implemented

English | [中文](2026-08-15-llm-wiki-first-landing.zh.md)

## Problem

A compiled markdown wiki keeps raw sources immutable and lets the model maintain `wiki/` pages. Instruction-only Skills cannot stop `write`/`edit` from overwriting `raw/`. A coding session with bash can also write around any filesystem policy. The idea needs a first landing that uses existing Harness extension points without inventing a `ctx.wiki` capability seam or a new `SessionEventMap` member.

## Decision

`@deepseek-ai/dsh-wiki-fs-policy` lives at `packages/fs/wiki-fs-policy/` next to `fs-observation-policy`. It is a function plugin (`name` / `inject` / `Config` / `apply`, no default export) with no `ctx` key. It denies configured mutation tools when `ctx.fs.contains` says the resolved target is inside the resolved `raw/` directory.

Enforcement is `tools/pre-execute`, not `fs/write-intent` (single-slot, already owned by observation policy) and not `ctx.tools.guard()` (synchronous; cannot `await ctx.fs.resolve`). The listener calls `next()` on the allow path. Every deny reason starts with `wiki-fs-policy:`, including thrown `resolve`/`stat` failures.

Config is schemastery with defaults (`.` / `raw` / `wiki` / `write`+`edit` / `file_path`). Relative layout names must not be absolute or contain `..`. Layout is checked on each mutation via `stat`, because `ctx.fs.resolve` of a missing `raw/` succeeds. Absolute `wikiRoot` is validated as an existing directory in `ctx.fs` at `apply()`. `rawRelPath` and `wikiRelPath` must not nest. The `tools/pre-execute` listener calls `next()` only after a successful allow, outside the resolve/stat catch.

`examples/llm-wiki/` is the first reachable composition. Headless tests boot `headless.cordis.yml` through `wiki-driver.ts` on an isolated copy of `workspace/` (own `.git`). Keyless snapshots use `headless.cordis.snapshot.yml` and `wiki-scripted-llm.ts` on `deepseek-official`. Scenarios: `raw-write-denied`, `wiki-write-allowed`, `skill-catalog`. Do not open the in-repo seed as a Web workspace. There is no `ctx.wiki` Service Definition until a second backend exists. A later `wiki_lint` tool, if added, registers on `ctx.tools` only. The copyable Web preset lives at `examples/llm-wiki/preset/wiki` (`preset.yml` name Wiki, `order: 50`). Humans copy it to `$DSH_HOME/.agent-presets/wiki`. Keyless maintainer snapshots are `ingest-loop`, `query-loop`, and `lint-loop`. With-key e2e in `examples/llm-wiki/tests/ingest.e2e.ts` asserts disk and tool paths only. The product CLI depends on `@deepseek-ai/dsh-wiki-fs-policy` so a copied user-preset resolves.

## Alternatives considered

**A `packages/wiki/{wiki,wiki-fs,tool-wiki}` capability seam.** Rejected: one provider wrapping `ctx.fs` is a facade, not a seam.

**Dedicated `wiki_ingest` / `wiki_query` / `wiki_lint` tools in this change.** Rejected: compilation is the model's job; this package only denies `raw/` writes.

**Listen on `fs/write-intent` or fork `ctx.fs`.** Rejected: the intent slot is first-wins and already owned; a forked provider still misses bash.

**A new `packages/wiki/` group.** Rejected: one listener does not pay for a group README trio and extra tsconfig wildcards.

**Hope the session cwd is a project root and enforce only via Skill.** Rejected: Skills are not a sandbox.

## Consequences

Compositions that mount this plugin get a prefixed tool-error denial for `write`/`edit` under `raw/`, including symlink-followed identities. `read`/`grep`/`glob` are unchanged. Disposing the fiber removes the listener. Shell remains an unsafe combination unless the composition omits it.

No new session events. No `SESSION_FORMAT_VERSION` bump. No `--preset` flag.

This fork also ships `dsh wiki` (`--profile wiki`): `dsh-wiki-app` over web-app, thinking disabled, system roster only `apps/cli/config/wiki-presets/wiki`, `includeUserRoot: false`. Put a reverse proxy with authentication in front; bind stays `127.0.0.1`. One team is one process and one workspace (`examples/team-wiki/`).

## Testing

Unit coverage in `packages/fs/wiki-fs-policy/tests/policy.spec.ts` uses real `dsh-fs-local` and dummy mutation tools: deny `raw/` write/edit with unchanged bytes, deny a not-yet-existing path and a `wiki/../raw/` traversal, allow `wiki/` write, pass `read`/`grep`, deny a `wiki/` symlink into `raw/`, deny missing path and missing session cwd, deny `raw` as a file and missing layout, deny a relative `wikiRoot` that is a file, reject a relative `wikiRoot` that contains `..`, prefix thrown `resolve`, fail loud on invalid Config, and stop denying after fiber dispose.

`examples/llm-wiki/tests/preset.spec.ts` asserts the copyable composition names `dsh-wiki-fs-policy` and does not name bash, pwsh, or `str_replace_editor`. `apps/cli/tests/web-agent-presets.e2e.ts` copies `examples/llm-wiki/preset/wiki` into the derived user root, `standingKeyFor('wiki')` mounts it, and a Wiki session has no `bash`/`str_replace_editor` while `write` under `raw/` is denied. With-key ingest in `examples/llm-wiki/tests/ingest.e2e.ts` asserts `raw/sample-article.md` is byte-identical to the seed.
