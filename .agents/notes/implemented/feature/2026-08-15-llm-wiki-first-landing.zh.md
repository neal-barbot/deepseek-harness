# Agent Note: LLM Wiki 首版落地 — 把 raw/ 不可变做成 tools/pre-execute 策略

Status: implemented

[English](2026-08-15-llm-wiki-first-landing.md) | 中文

## 问题

编译型 markdown wiki 要求原文不可变，并由模型维护 `wiki/` 页面。仅靠 Skill 说明无法阻止 `write`/`edit` 覆盖 `raw/`。带 bash 的编码会话还可以绕过任何文件系统策略。这个想法需要一次首版落地：使用现有 Harness 扩展点，而不发明 `ctx.wiki` 能力缝或新的 `SessionEventMap` 成员。

## 决策

`@deepseek-ai/dsh-wiki-fs-policy` 放在 `packages/fs/wiki-fs-policy/`，与 `fs-observation-policy` 并列。它是函数插件（`name` / `inject` / `Config` / `apply`，无 default export），没有 `ctx` 键。当 `ctx.fs.contains` 判定解析后的目标位于解析后的 `raw/` 目录内时，它拒绝已配置的变更工具。

强制点是 `tools/pre-execute`，不是 `fs/write-intent`（单槽，已被观察策略占用），也不是 `ctx.tools.guard()`（同步，不能 `await ctx.fs.resolve`）。允许路径必须调用 `next()`。每条拒绝原因都以 `wiki-fs-policy:` 开头，包括抛出的 `resolve`/`stat` 失败。

Config 使用带默认值的 schemastery（`.` / `raw` / `wiki` / `write`+`edit` / `file_path`）。相对布局名不得为绝对路径或包含 `..`。布局在每次变更时通过 `stat` 检查，因为对缺失 `raw/` 调用 `ctx.fs.resolve` 仍会成功。绝对 `wikiRoot` 在 `apply()` 时必须已是 `ctx.fs` 中存在的目录。`rawRelPath` 与 `wikiRelPath` 不得互相嵌套。`tools/pre-execute` 监听器只在允许成功之后、在 resolve/stat 的 catch 之外调用 `next()`。

`examples/llm-wiki/` 是第一条可到达的组合。Headless 测试通过 `wiki-driver.ts` 在 `workspace/` 的隔离副本（自有 `.git`）上启动 `headless.cordis.yml`。无密钥 snapshot 使用 `headless.cordis.snapshot.yml` 以及挂在 `deepseek-official` 上的 `wiki-scripted-llm.ts`。场景：`raw-write-denied`、`wiki-write-allowed`、`skill-catalog`。不要把仓内种子当作 Web 工作区打开。在出现第二个后端之前，没有 `ctx.wiki` Service Definition。以后若增加 `wiki_lint`，也只注册到 `ctx.tools`。可拷贝的 Web 预设位于 `examples/llm-wiki/preset/wiki`（`preset.yml` 名称为 Wiki，`order: 50`）。人把它拷到 `$DSH_HOME/.agent-presets/wiki`。无密钥维护 snapshot 是 `ingest-loop`、`query-loop` 和 `lint-loop`。带密钥的 e2e 在 `examples/llm-wiki/tests/ingest.e2e.ts`，只断言磁盘和工具路径。产品 CLI 依赖 `@deepseek-ai/dsh-wiki-fs-policy`，以便拷贝后的用户预设能解析。

## 考虑过的替代方案

**`packages/wiki/{wiki,wiki-fs,tool-wiki}` 完整能力缝。** 否决：只有一个包一层 `ctx.fs` 的提供方是门面，不是缝。

**本次就加 `wiki_ingest` / `wiki_query` / `wiki_lint` 工具。** 否决：编译是模型的工作；本包只拒绝写入 `raw/`。

**监听 `fs/write-intent` 或分叉 `ctx.fs`。** 否决：intent 槽是先注册者获胜且已被占用；分叉提供方仍然挡不住 bash。

**新建 `packages/wiki/` 组。** 否决：一个监听器付不起一组 README 三件套和额外 tsconfig 通配符。

**指望会话 cwd 就是项目根，并只靠 Skill 约束。** 否决：Skill 不是沙箱。

## 后果

挂载本插件的组合会对 `raw/` 下的 `write`/`edit` 给出带前缀的工具错误拒绝，包括跟随符号链接后的身份。`read`/`grep`/`glob` 不变。释放 fiber 会去掉监听器。除非组合去掉 shell，否则 bash 仍是不安全组合。

没有新的 session 事件。不提升 `SESSION_FORMAT_VERSION`。没有 `--preset` 开关。

本 fork 另外提供 `dsh wiki`（`--profile wiki`）：在 web-app 上叠 `dsh-wiki-app`，关闭 thinking，系统花名册只有 `apps/cli/config/wiki-presets/wiki`，`includeUserRoot: false`。前面放带认证的反代；监听仍是 `127.0.0.1`。一个团队对应一个进程和一份工作区（`examples/team-wiki/`）。

## 测试

`packages/fs/wiki-fs-policy/tests/policy.spec.ts` 使用真实 `dsh-fs-local` 和哑变更工具覆盖：拒绝 `raw/` 写入/编辑且字节不变，拒绝尚未存在的路径和 `wiki/../raw/` 穿越，允许 `wiki/` 写入，放行 `read`/`grep`，拒绝指向 `raw/` 的 `wiki/` 符号链接，拒绝缺失路径和缺失会话 cwd，拒绝 `raw` 为文件和缺失布局，拒绝相对 `wikiRoot` 指向文件，拒绝包含 `..` 的相对 `wikiRoot`，给抛出的 `resolve` 加前缀，错误 Config 在加载时失败，以及 fiber dispose 后停止拒绝。

`examples/llm-wiki/tests/preset.spec.ts` 断言可拷贝组合点名 `dsh-wiki-fs-policy`，且不含 bash、pwsh 或 `str_replace_editor`。`apps/cli/tests/web-agent-presets.e2e.ts` 把 `examples/llm-wiki/preset/wiki` 拷进派生用户根，`standingKeyFor('wiki')` 挂载它；Wiki 会话没有 `bash`/`str_replace_editor`，对 `raw/` 的 `write` 被拒绝。带密钥 ingest（`examples/llm-wiki/tests/ingest.e2e.ts`）断言 `raw/sample-article.md` 与种子字节相同。
