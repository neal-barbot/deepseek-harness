# @deepseek-ai/dsh-wiki-fs-policy

[English](README.md) | 中文

**wiki-fs-policy 插件**：拒绝解析目标落在 wiki 工作区不可变 `raw/` 树内的面向模型 `write`/`edit`。它**不**注册 `ctx` 服务。它监听 `tools/pre-execute`，而不是 `fs/write-intent`（该单槽瀑布属于 [`dsh-fs-observation-policy`](../fs-observation-policy)）。

```ts
import type { Context } from '@deepseek-ai/cordis'
import * as WikiFsPolicy from '@deepseek-ai/dsh-wiki-fs-policy'

declare const ctx: Context

await ctx.plugin(WikiFsPolicy)
```

把它与 `ctx.fs` 提供方和 `dsh-tool-fs` 一起加载。wiki 会话还必须去掉 shell 工具；本插件看不到对 `raw/` 的 `bash` 重定向。

## 配置

所有字段均可选。Loader 会填入默认值；没有 `config:` 的行也合法。

| 字段 | 默认值 | 规则 |
|---|---|---|
| `wikiRoot` | `.` | 包含 `rawRelPath` 与 `wikiRelPath` 的目录。相对值相对会话 cwd 解析，且不得包含 `..`。绝对值必须在 `apply()` 时已作为 `ctx.fs` 中的目录存在。 |
| `rawRelPath` | `raw` | 相对、非空、不含 `..`，且不等于 `wikiRelPath`。 |
| `wikiRelPath` | `wiki` | 与 `rawRelPath` 相同约束。 |
| `requireLayout` | `true` | 除非解析后的 wiki 根下这两个路径都是目录，否则拒绝每一次已配置变更。 |
| `mutationTools` | `['write', 'edit']` | 非空工具名列表。 |
| `pathArgument` | `file_path` | 保存路径的工具参数键（`dsh-tool-fs`）。必须非空。 |

错误配置会在 `apply()` 抛出带 `wiki-fs-policy:` 前缀的消息。布局在每次变更时检查，而不是在会话开始时：缺失的 `raw/` 上 `ctx.fs.resolve` 仍会成功，`stat` 才是失败点。

## 门禁如何参与

在 `tools/pre-execute` 上，对已配置的变更工具：

1. 读取路径参数。缺失或为空 → 拒绝。
2. 解析 `wikiRoot`（`resolveWikiRoot`），再通过 `ctx.fs.resolve` 解析 `rawRelPath` 与 `wikiRelPath`。
3. `requireLayout` 为 true 时对两者 `stat`；缺失或不是目录 → 拒绝。
4. 解析变更路径。`ctx.fs.contains(rawRoot, target)` → 拒绝。
5. 否则调用 `next()`。

每条拒绝原因都以 `wiki-fs-policy:` 开头。`resolve` 会跟随符号链接，因此指向 `raw/` 的 `wiki/` 链接会被拒绝。抛出的 `resolve`/`stat` 错误会变成带前缀的拒绝，而不是泛化的 pre-execute 失败。

本插件**不**调用 `ctx.tools.guard()`（`ToolGuard` 不能 `await ctx.fs.resolve`）。它**不**监听 `fs/write-intent` / `fs/edit-intent`。

## 模型体验

无，因为本插件不贡献提示词文本；拒绝表现为普通工具错误。

#### KV Cache 影响

拒绝会在可复用请求前缀之后追加一条普通工具错误结果，不会使现有 KV Cache 条目失效。

## 已知限制与暂缓事项

- **Shell 仍可写入 `raw/`** — 从 wiki 组合中去掉 `bash`/`pwsh`；本插件只看见 `ctx.tools` 变更。
- **默认 Config 不覆盖 `str_replace_editor`** — 它使用参数 `path`，并把读取（`view`）和变更混在一起。wiki 组合必须去掉它；不要只把它的名字加进 `mutationTools`。
- **不强制 `wiki/log.md` 只追加** — 覆盖日志仍由 Skill/lint 负责，直到以后有工具。
- **不在代码中拒绝 `.obsidian/`** — Skill 禁止写入；本插件不禁止。
- **没有 `ctx.wiki` 缝** — 在出现第二个后端之前，不会有 Service Definition。
