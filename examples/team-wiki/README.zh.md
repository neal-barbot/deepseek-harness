# team-wiki

[English](README.md) | 中文

本 fork 上的单团队 Wiki 产品。一个进程、一份工作区、浏览器前面一道密码。不是多租户 SaaS。

## 得到什么

- `dsh wiki` — 只有 Wiki agent 的 Web（没有 bash / Code / 极简）
- 关闭 thinking，提问不会先静默推理很久
- `raw/` 仍然不可变；团队把原文丢进去，再让模型 ingest
- Caddy basic-auth 反代在 8080；`dsh wiki` 仍听 `127.0.0.1:3080`

## 本机跑

仓库根目录，先 `pnpm install` 和 `pnpm run build`：

```sh
mkdir -p "${DSH_HOME:-$HOME/.dsh-wiki}"
cp -R examples/team-wiki/workspace ~/team-wiki
cd ~/team-wiki && git init
cd /path/to/deepseek-harness
DSH_HOME="${DSH_HOME:-$HOME/.dsh-wiki}" pnpm dsh wiki --port 3080 --trusted-host localhost:8080
```

另一个终端，在 `examples/team-wiki/`：

```sh
export WIKI_USER=team
export WIKI_HASH="$(caddy hash-password --plaintext "$WIKI_PASSWORD")"
docker compose up
```

打开 `http://localhost:8080`，登录，选 `~/team-wiki`，开会话。模式只有 **Wiki**。

提问前在环境或 `$DSH_HOME/settings.yaml` 里放好 `DEEPSEEK_API_KEY`。

## 部署（一个公司团队）

1. 在私有虚拟机上 clone 本 fork。
2. `pnpm install && pnpm run build`。
3. 团队工作区放在持久盘（从这里的 `workspace/` 起步）。
4. `dsh wiki` 绑 `127.0.0.1`，`--trusted-host` 写成浏览器访问的主机名。
5. 前面放 Caddy 或 nginx，HTTPS + basic auth（本目录 Compose 是 HTTP 形态）。
6. 不要对外暴露 3080。不要在这台机器上跑 `dsh web` — 那套仍带编码 preset。

一个客户团队 = 一台虚拟机（或一套 compose）= 一份工作区。另一个客户另起一套。
