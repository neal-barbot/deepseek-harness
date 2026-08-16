# `@deepseek-ai/dsh-wiki-app`

English | [中文](README.zh.md)

The Team Wiki profile layer. [`cordis.patch.yml`](cordis.patch.yml) rides over [`dsh-base`](../base/README.md) and [`dsh-web-app`](../web-app/README.md): it locks DeepSeek thinking off, sets the agent-preset default to `wiki`, and turns off the writable user-preset root so a team instance cannot grow a bash composition from `$DSH_HOME/.agent-presets`. The Wiki-only system roster lives at `apps/cli/config/wiki-presets/` and is patched in by the CLI when the profile name is `wiki`.

`dsh wiki` is the launcher alias for `--profile wiki`. Bind remains `127.0.0.1`; put a reverse proxy with authentication in front. See [`examples/team-wiki/`](../../../examples/team-wiki/README.md).

## Model Experience

None. This bundle writes no prompt text; it only changes adapter thinking policy and the preset roster.

#### KV Cache effect

Turning thinking off removes reasoning tokens from the request prefix and does not add a prompt section.
