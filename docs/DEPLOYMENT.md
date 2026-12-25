# 发布与恢复

静态站由 GitHub Pages 提供，入口 https://qynebula.github.io/mini-game-arcade/ 。推送 main 可触发站点发布。确认发布对应的提交和实际资源版本。静态发布与 Cloudflare 部署分开验证。

| 目标 | Worker 名称 | 域名 | 何时更新 |
|---|---|---|---|
| 共享房间 | mini-game-arcade-rooms | rooms.hmarcade.dpdns.org | 房间、复盘或服务端引用的规则、电脑策略变化 |
| 九席桌游 | renmin-arcade-playtest | renmin.hmarcade.dpdns.org | 独立前端、规则书、服务或 AI 变化 |
| 引擎资源 | arcade-stockfish | stockfish.hmarcade.dpdns.org | Stockfish 文件或响应头变化 |

大陆直连曾在默认 workers.dev 域名出现问题。保留三个自定义域名，不能仅凭境外健康检查断言大陆访问正常。

## 发布前

核对账号、Git 差异、远端分支、线上版本和 wrangler.jsonc 的 routes、绑定及迁移。仅发布授权范围内的目标。HTTP 密钥应限定 api.cloudflare.com，变量名 CLOUDFLARE_API_TOKEN。验证令牌用 GET /client/v4/user/tokens/verify，验证资源访问另做只读查询。勿输出令牌或把它嵌入命令行。配置和权限不随 Git 自动传递。

## 按需选择命令

以下为生产写入命令，从仓库根执行，每次只选涉及的服务。保留旧客户端兼容期。独立静态资源先通过 stage 生成。

```sh
(cd workers/rooms && npm run deploy)
```

```sh
node workers/renmin/stage.mjs && workers/rooms/node_modules/.bin/wrangler deploy --config workers/renmin/wrangler.jsonc
```

```sh
node workers/stockfish/stage.mjs && workers/rooms/node_modules/.bin/wrangler deploy --config workers/stockfish/wrangler.jsonc
```

发布后检查对应自定义域名，房间和九席服务查 /health，引擎查 JS、WASM 与跨域响应头。记录提交和 Worker 版本。必要时回退代码前先确认存档和数据库兼容性，回退 Worker 不会自动恢复数据。不要通过删除 Durable Objects 或 D1 解决版本冲突。
