# llm-wiki

[English](README.md) | 中文

面向 DeepSeek Harness 的编译型 markdown wiki 工作区。原文留在 `raw/`。模型维护 `wiki/`。本叶子不是产品 profile，也不是 MCP memory。

## 隔离

不要把本仓库里的 `examples/llm-wiki/workspace` 当作 Web 工作区打开。Wiki 仍会从预设的 `customSkillDirs` 编目 `llm-wiki`，也仍会加载种子里的 `AGENTS.md`（`wiki/index.md` 是项目根标记），但 `dsh-skill-filesystem` 会走到最近的 `.git`（也就是本 harness 仓库根），并合并 harness 的 Skill 树。

把种子拷出去并自建 git 根：

```sh
cp -R examples/llm-wiki/workspace ~/my-wiki
cd ~/my-wiki && git init
```

测试用 `tests/fixtures/isolate-workspace.ts` 拷贝种子并放一个 `.git` 哨兵，让 Skill 发现停在 wiki 根。

## Web（对外说明的人工路径）

```sh
mkdir -p "${DSH_HOME:-$HOME/.dsh}/.agent-presets"
cp -R examples/llm-wiki/preset/wiki "${DSH_HOME:-$HOME/.dsh}/.agent-presets/wiki"
pnpm dsh web
```

打开隔离后的工作区（`~/my-wiki`），然后选择 **Wiki**。没有 `--preset` 开关。产品 Loader 从 CLI 包解析 `@deepseek-ai/dsh-wiki-fs-policy`。

## Headless（本叶子）

在隔离副本上通过 `tests/fixtures/wiki-driver.ts` 启动 `headless.cordis.yml`。该组合去掉 bash、jobs 和 Code Mode。这是唯一对外说明的 headless 路径。

无密钥 snapshot 使用 `headless.cordis.snapshot.yml`：它整行禁用 DeepSeek 适配器和 `dsh-time-context`，并在 `deepseek-official` 路由上插入 `wiki-scripted-llm.ts`。不要只补丁 `agent-spine` 的一部分，除非重写其完整 config。

## 不安全组合

- 只把 `wiki-fs-policy` 用 `dsh web --patch` 或 `dsh --profile headless --patch` 挂到 `standard` / 产品 headless 上。bash 仍可写入 `raw/`。
- 把仓内种子当作 Web 工作区打开。

## 区分

`examples/mcp-memory/` 连接外部记忆服务器。本叶子是模型编译的普通 markdown 文件。
