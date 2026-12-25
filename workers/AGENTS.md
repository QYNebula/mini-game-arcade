# 后端维护

从仓库根读 docs/DEPLOYMENT.md。修改共享房间时一并检查 js/room-client.js、对应游戏规则和联机界面。服务端校验座位、回合和版本，测试重复请求、断线重连、离线代打及各座位可见性。保留自定义域名及精确来源白名单。

- rooms/worker.js 的 GameRoom 负责三款游戏。大亨未结束房间保留，空置准备房和已结束房间按既有策略清理。不得将棋类超时策略直接套用到大亨。
- TycoonReviews 使用独立 SQLite 存储，详见 rooms/REVIEWS.md。7 天没有新进度后停止查询。本地分享可关。读接口用 TYCOON_REVIEW_TOKEN，Cloudflare 管理令牌不能代替。调整事件格式同步核对客户端、接收校验、版本兼容及 CLI。
- renmin/worker.js 的 RenminRoom 保存房间和消息。DIAGNOSTICS 绑定 D1，定时清理超过 24 小时的 AI 诊断。房间消息另按房间和对局生命周期清理。复盘先核对房间、对局、时间及数据完整性。不要声称诊断表包含完整聊天。
- 真实服务与本地 Wrangler 数据分开。测试避免消耗线上模型额度，检查输出不泄漏玩家私信或凭据。
