# 联机后端（零依赖）

一个进程、一个端口，只提供 `/api`。静态文件由 Nginx 直接发，不经过它。

## 为什么不用数据库、不 npm install

- 3M / 4G 的小机器上，装 Postgres 或编译 `better-sqlite3` 是最容易翻车的环节
- 数据量级：一局 state 几十 KB、房间几百个，文件足够
- 好处：`git pull` 完直接 `systemctl start`，没有构建步骤

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | `{ ok, rooms, version }` |
| GET | `/api/rooms/:code/head` | `{ turn, updated_at }`，轮询用，不传 state |
| POST | `/api/db/:table/query` | `{ filters, order, limit, single }` |
| POST | `/api/db/:table/insert` | `{ rows }` |
| POST | `/api/db/:table/update` | `{ patch, filters }`，返回**受影响行** |
| POST | `/api/rpc/:name` | `warchess_room_get` / `warchess_snapshot_get` / `warchess_snapshot_list` |

表：`warchess_rooms` `warchess_chat` `warchess_presence` `warchess_snapshots` `warchess_maps` `warchess_levels` `warchess_reports`

`filters` 是 `[[列, 运算符, 值]]`，运算符支持 `eq` `neq` `gt` `lt`。

**乐观锁**：提交回合时带上 `["turn","eq",旧值]`，别人先提交了就会返回空数组（受影响 0 行），前端据此提示冲突。这是整个联机唯一需要的并发控制。

## 数据布局

```
/var/lib/warchess/
  rooms/<code>.json          整局快照，整块覆盖
  chat/<code>.jsonl          追加日志，按 id 增量读
  presence/<code>-<cid>.json 心跳，45 秒没动静就不算在线
  snapshots|maps|levels|reports/<id>.json
```

所有写都是「写临时文件 → rename」，断电最多丢一次写，不会留半个 JSON。

清理：房间 7 天无活动删除（`WARCHESS_ROOM_TTL_DAYS` 可调），在线状态 45 秒过期，每 10 分钟扫一次。

## 本地跑

```bash
WARCHESS_DATA=./.tmp/data WARCHESS_STATIC=_publish PORT=8787 node server/index.mjs
```

带 `WARCHESS_STATIC` 时它会顺带托管静态目录，本地不需要 Nginx。

## 上线

```bash
bash deploy/deploy.sh          # 构建 → 预压缩 → 打包 → scp → 远端装服务 → 自检
```

它会做：静态文件铺到 `/var/www/warchess`、服务装到 `/opt/warchess/server`、systemd unit 装到 `/etc/systemd/system/warchess.service`、数据目录 `/var/lib/warchess`、Nginx 配置覆盖并 reload。

## 边界（必须写下来）

服务端**不跑规则**，state 是整块存取的。所以：

- 房间码就是钥匙，拿到码就能读到整局状态，迷雾只是界面不给你看
- 想防作弊，得把 `playerView` 挪到服务端算，那是另一件事
- 聊天没有身份校验，别在里面放假名和联系方式
