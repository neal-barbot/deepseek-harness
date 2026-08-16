# llm-wiki

English | [中文](README.zh.md)

A compiled markdown wiki workspace for DeepSeek Harness. Raw sources stay in `raw/`. The model maintains `wiki/`. This leaf is not a product profile and not MCP memory.

## Isolation

Do not open `examples/llm-wiki/workspace` as a Web workspace from this clone. Wiki still catalogs `llm-wiki` from the preset `customSkillDirs` and still loads the seed `AGENTS.md` (`wiki/index.md` is a project-root marker), but `dsh-skill-filesystem` walks to the nearest `.git` (this harness root) and merges the harness skill trees.

Copy the seed out and give it its own git root:

```sh
cp -R examples/llm-wiki/workspace ~/my-wiki
cd ~/my-wiki && git init
```

Tests use `tests/fixtures/isolate-workspace.ts` to copy the seed and add a `.git` sentinel so skill discovery stops at the wiki.

## Web (the advertised human path)

```sh
mkdir -p "${DSH_HOME:-$HOME/.dsh}/.agent-presets"
cp -R examples/llm-wiki/preset/wiki "${DSH_HOME:-$HOME/.dsh}/.agent-presets/wiki"
pnpm dsh web
```

Open the isolated workspace (`~/my-wiki`) and pick **Wiki**. There is no `--preset` flag. The product Loader resolves `@deepseek-ai/dsh-wiki-fs-policy` from the CLI package.

## Headless (this leaf)

Boot `headless.cordis.yml` through `tests/fixtures/wiki-driver.ts` on an isolated copy. That composition omits bash, jobs, and Code Mode. It is the only advertised headless path.

Keyless snapshots use `headless.cordis.snapshot.yml`, which disables the DeepSeek adapter and `dsh-time-context` as whole rows and inserts `wiki-scripted-llm.ts` on the `deepseek-official` route. Do not patch `agent-spine` unless you restate its full config.

## Unsafe combinations

- `dsh web --patch` or `dsh --profile headless --patch` of only `wiki-fs-policy` onto `standard` / product headless. Bash can still write `raw/`.
- Opening the in-repo seed as a Web workspace.

## Distinguisher

`examples/mcp-memory/` connects an external memory server. This leaf is ordinary markdown files the model compiles.
