# team-wiki

English | [中文](README.zh.md)

One-team Wiki product on this fork. One process, one workspace, one password in front of the browser. Not multi-tenant SaaS.

## What you get

- `dsh wiki` — Web UI with only the Wiki agent (no bash / Code / Minimal)
- Thinking off, so questions start answering without a long silent reasoner
- `raw/` is still immutable; the team drops sources there and asks the model to ingest
- Caddy basic-auth reverse proxy on port 8080; `dsh wiki` stays on `127.0.0.1:3080`

## Run (this machine)

From the repository root, after `pnpm install` and `pnpm run build`:

```sh
mkdir -p "${DSH_HOME:-$HOME/.dsh-wiki}"
cp -R examples/team-wiki/workspace ~/team-wiki
cd ~/team-wiki && git init
cd /path/to/deepseek-harness
DSH_HOME="${DSH_HOME:-$HOME/.dsh-wiki}" pnpm dsh wiki --port 3080 --trusted-host localhost:8080
```

In another terminal, from `examples/team-wiki/`:

```sh
export WIKI_USER=team
export WIKI_HASH="$(caddy hash-password --plaintext "$WIKI_PASSWORD")"
docker compose up
```

Open `http://localhost:8080`, sign in, pick `~/team-wiki`, start a session. The only mode is **Wiki**.

Set `DEEPSEEK_API_KEY` in the environment or in `$DSH_HOME/settings.yaml` before the first question.

## Deploy (one company team)

1. Clone this fork on a private VM.
2. `pnpm install && pnpm run build`.
3. Put the team workspace on a persistent disk (start from `workspace/` here).
4. Run `dsh wiki` bound to `127.0.0.1` with `--trusted-host` set to the public hostname the browser uses.
5. Put Caddy or nginx in front with HTTPS and basic auth (this folder's Compose file is the HTTP form).
6. Do not publish port 3080. Do not run `dsh web` on that host — it still ships the coding presets.

One customer team = one VM (or one compose stack) = one workspace. Another customer is another stack.
