# 开发与架构

大厅入口 index.html，目录 js/catalog.js。js/save-store.js 使用浏览器 localStorage。协议、域名或端口改变会得到另一份存储。预览中看不到正式站存档不代表丢档。

| 游戏指引 | 主要入口 | 运行与数据 |
|---|---|---|
| [城市地铁](../games/metro/AGENTS.md) | game.js、simulation.js | 浏览器模拟、本机存档 |
| [进步模拟器](../games/progress/AGENTS.md) | game.js、career.js | 本机存档，含版本迁移 |
| [五子棋](../games/gomoku/AGENTS.md) | game.js、computer.js | 本地算法，联机用共享房间 |
| [国际象棋](../games/chess/AGENTS.md) | game.js、engine-loader.js | 浏览器 Stockfish，联机用共享房间 |
| [进步大亨](../games/tycoon/AGENTS.md) | app.mjs、rules.mjs | 本机与服务器各自存档，复盘独立 |
| [人民的名义](../games/renmin/AGENTS.md) | online/table.js、workers/renmin | 独立 Worker，房间与诊断分开 |

## 本地开发

安装依赖用 npm ci --prefix workers/rooms。Wrangler 版本由该目录锁文件固定。根目录 AGENTS.md 有回归命令。测试也要覆盖实际触屏操作和刷新续玩，自动化测试未覆盖所有游戏。

在云电脑内部可用 README 的回环地址。给平板预览时，仅在工作区的独立临时目录提供已审查的公开文件，排除 .git、workers、凭据和测试数据。可用以下命令复制已跟踪文件的工作区版本，包括未提交修改。新文件需另行纳入并检查。

```sh
preview=$(mktemp -d ../arcade-preview.XXXXXXXX)
git ls-files -z -- index.html styles.css assets games js | tar --null -T - -cf - | tar -C "$preview" -xf -
python3 -m http.server 3000 --bind 0.0.0.0 --directory "$preview"
```

复制后修改源码需刷新副本。启动静态服务不会自动隔离网络。打开预览前检查以下两项：

- games/gomoku/online-config.js 被两款棋和大亨共用。仅 HTTP localhost 和 127.0.0.1 自动指向本机 8787。HTTPS 预览默认指向正式房间，大亨的本地复盘也可能上传。测试时在预览副本改为隔离地址，或用本地同源反向代理转发 HTTP 和 WebSocket。仅在测试 Worker 允许精确的预览来源，核对请求目标后再建房。
- js/catalog.js 中人民的名义直达正式站。测试用独立 8788 的页面，在预览副本替换入口。使用本地存储和模拟 AI，避免注入生产模型凭据。

共享服务按 README 启动，GET http://127.0.0.1:8787/health 应包含 arcade-rooms 和三个游戏标识。人民的名义在仓库根执行：

```sh
node workers/renmin/stage.mjs
workers/rooms/node_modules/.bin/wrangler dev --local --port 8788 --config workers/renmin/wrangler.jsonc
```

检查 /health 和页面。仅需云端预览直连且确认访问隔离后，才给本地 Wrangler 加 --ip 0.0.0.0。两套 Worker 同时启动注意调试端口冲突。
