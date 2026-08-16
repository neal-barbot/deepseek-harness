# @deepseek-ai/dsh-wiki-fs-policy

English | [中文](README.zh.md)

The **wiki-fs-policy plugin**: it denies model-facing `write`/`edit` whose resolved target sits inside a wiki workspace's immutable `raw/` tree. It registers **no** `ctx` service. It listens on `tools/pre-execute`, not on `fs/write-intent` (that single-slot waterfall belongs to [`dsh-fs-observation-policy`](../fs-observation-policy)).

```ts
import type { Context } from '@deepseek-ai/cordis'
import * as WikiFsPolicy from '@deepseek-ai/dsh-wiki-fs-policy'

declare const ctx: Context

await ctx.plugin(WikiFsPolicy)
```

Load it next to a `ctx.fs` provider and `dsh-tool-fs`. A wiki session must also omit shell tools; this plugin cannot see `bash` redirection into `raw/`.

## Config

All fields are optional. The Loader fills defaults; a row with no `config:` is valid.

| Field | Default | Rules |
|---|---|---|
| `wikiRoot` | `.` | Directory that contains `rawRelPath` and `wikiRelPath`. Relative values resolve against the session cwd and must not contain `..`. An absolute value must exist as a directory in `ctx.fs` at `apply()`. |
| `rawRelPath` | `raw` | Relative, non-empty, no `..`, not equal to `wikiRelPath`. |
| `wikiRelPath` | `wiki` | Same constraints as `rawRelPath`. |
| `requireLayout` | `true` | Each configured mutation is denied unless both paths exist as directories under the resolved wiki root. |
| `mutationTools` | `['write', 'edit']` | Non-empty tool names. |
| `pathArgument` | `file_path` | Tool-argument key holding the path (`dsh-tool-fs`). Must be non-empty. |

Misconfiguration throws at `apply()` with a `wiki-fs-policy:` message. Layout is checked on each mutation, not at session start: `ctx.fs.resolve` of a missing `raw/` succeeds, and `stat` is the fail-loud point.

## How the gate participates

On `tools/pre-execute`, for a configured mutation tool:

1. Read the path argument. Missing or empty → deny.
2. Resolve `wikiRoot` (`resolveWikiRoot`), then `rawRelPath` and `wikiRelPath` through `ctx.fs.resolve`.
3. When `requireLayout` is true, `stat` both; missing or non-directory → deny.
4. Resolve the mutation path. `ctx.fs.contains(rawRoot, target)` → deny.
5. Otherwise call `next()`.

Every deny reason starts with `wiki-fs-policy:`. `resolve` follows symlinks, so a `wiki/` link into `raw/` is denied. Thrown `resolve`/`stat` errors become prefixed denials, not generic pre-execute failures.

This plugin does **not** call `ctx.tools.guard()` (`ToolGuard` cannot `await ctx.fs.resolve`). It does **not** listen to `fs/write-intent` / `fs/edit-intent`.

## Model Experience

None, as this plugin contributes no prompt text; denials appear as ordinary tool errors.

#### KV Cache effect

A denial appends an ordinary tool-error result after the reusable request prefix and does not invalidate existing KV-cache entries.

## Known Limitations and Deferred Work

- **Shell can still write `raw/`** — omit `bash`/`pwsh` from the wiki composition; this plugin only sees `ctx.tools` mutations.
- **`str_replace_editor` is not covered by the default Config** — it uses argument `path` and mixes read (`view`) with mutations. The wiki composition must omit it; do not add the name to `mutationTools` alone.
- **Append-only `wiki/log.md` is not enforced** — overwriting the log is a Skill/lint concern until a later tool exists.
- **`.obsidian/` is not code-denied** — the Skill forbids writing it; this plugin does not.
- **No `ctx.wiki` seam** — a second backend is required before a Service Definition exists.
