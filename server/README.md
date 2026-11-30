# 自建联机服务

需要 Node.js 22.18 或以上。后端直接使用项目的规则模块，Nginx 提供网页和同源 `/api`。运行服务时无需安装前端依赖。

## 房间协议

| POST 路径 | 用途 |
|---|---|
| `/api/rooms` | 创建标准局，或由房主导入当前本机棋局 |
| `/api/rooms/:code/info` | 读取席位占用、当前行动方和观战状态 |
| `/api/rooms/:code/claim` | 原子入座或恢复已有席位 |
| `/api/rooms/:code/snapshot` | 按凭证读取该席位的可见棋局 |
| `/api/rooms/:code/action` | 提交单个动作，由服务端运行规则 |
| `/api/rooms/:code/auto` | 由服务端执行电脑回合或本席位的指挥官计划 |
| `/api/rooms/:code/undo` | 撤回本席位未交回合、未获得新视野的最近一次可逆行动 |
| `/api/rooms/:code/chat` | 按房间授权读取或追加聊天，发言身份由服务端确定 |
| `/api/rooms/:code/presence` | 观战心跳和人数 |

席位凭证留在玩家浏览器，服务端持久化摘要。房间码用于邀请，回包只包括席位占用状态。动作写入校验凭证和房间版本号，版本冲突返回 409。请求成功后立即保存，刷新从服务器继续。

标准对局在服务端生成。用当前局面建房时，导入者在本地已经接触过原局面，适合自选图和关卡。开启迷雾时，服务端按席位裁剪敌方单位、私有记录和未探索地形。无雾局与已结束的对局可以观战。公开部署应通过 HTTPS 保护传输中的凭证。

旧房间协议曾返回席位凭证。旧房间数据保留在磁盘，旧房间和通用房间接口返回 410。玩家使用新版网页重新建房即可进入新协议。新版联机需要部署这一份自建后端。

## 本地验证

```bash
npm run build
npm run test:room
WARCHESS_DATA=./.tmp/data WARCHESS_STATIC=dist PORT=8787 node --experimental-strip-types server/index.mjs
```

`test:room` 使用环回地址和独立临时数据目录。`WARCHESS_STATIC` 可让 HTTP 服务同时托管本地网页。生产 Nginx 仍可通过 `GET /api/health` 检查运行状态。

房间按 `WARCHESS_ROOM_TTL_DAYS` 清理，默认七天。部署脚本会打包前端、后端和共享规则源码，数据目录位于 `/var/lib/warchess`。
