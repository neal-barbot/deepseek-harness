# `@deepseek-ai/dsh-wiki-app`

[English](README.md) | 中文

团队 Wiki 的 profile 层。[`cordis.patch.yml`](cordis.patch.yml) 叠在 [`dsh-base`](../base/README.md) 与 [`dsh-web-app`](../web-app/README.md) 之上：关闭 DeepSeek thinking，把 agent preset 默认设为 `wiki`，并关掉可写的用户 preset 根，避免团队实例从 `$DSH_HOME/.agent-presets` 长出带 bash 的组合。仅含 Wiki 的系统花名册在 `apps/cli/config/wiki-presets/`，由 CLI 在 profile 名为 `wiki` 时打进去。

`dsh wiki` 是 `--profile wiki` 的启动器别名。监听仍是 `127.0.0.1`；前面放带认证的反代。见 [`examples/team-wiki/`](../../../examples/team-wiki/README.md)。

## 模型体验

无。本组合包不写提示词，只改适配器 thinking 策略和 preset 花名册。

#### KV 缓存效果

关闭 thinking 会从请求前缀去掉推理 token，不增加提示词分节。
