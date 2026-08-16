# llm-wiki

English | [中文](README.zh.md)

A compiled markdown wiki workspace for DeepSeek Harness. Raw sources stay in `raw/`. The model maintains `wiki/`. This leaf is not a product profile and not MCP memory.

## Isolation

Do not open `examples/llm-wiki/workspace` as a Web workspace from this clone. `dsh-skill-filesystem` walks to the nearest `.git` (the harness root), so `llm-wiki` is not catalogued and the harness `AGENTS.md` loads instead.

Copy the seed out and give it its own git root:

```sh
cp -R examples/llm-wiki/workspace ~/my-wiki
cd ~/my-wiki && git init
```

Tests use `tests/fixtures/isolate-workspace.ts` to do the same into a temp directory.

## Headless run (this leaf)

Boot `headless.cordis.yml` through `tests/fixtures/wiki-driver.ts` on an isolated copy. That composition omits bash, jobs, and Code Mode. It is the only advertised headless path.

Keyless snapshots use `headless.cordis.snapshot.yml`, which disables the DeepSeek adapter and `dsh-time-context` as whole rows and inserts `wiki-scripted-llm.ts` on the `deepseek-official` route. Do not patch `agent-spine` unless you restate its full config.

## Web path (PR3)

Copy `preset/wiki` to `$DSH_HOME/.agent-presets/wiki`, open the isolated workspace, and pick Wiki. There is no `--preset` flag.

## Unsafe combinations

- `dsh web --patch` or `dsh --profile headless --patch` of only `wiki-fs-policy` onto `standard` / product headless. Bash can still write `raw/`.
- Opening the in-repo seed as a Web workspace.

## Distinguisher

`examples/mcp-memory/` connects an external memory server. This leaf is ordinary markdown files the model compiles.
