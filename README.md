# 12306-cli

纯 CLI 的中国铁路 12306 余票、车站和经停查询工具。**无 MCP 依赖**，适合 shell、脚本、Hermes terminal、CI/cron/watchdog 等场景直接调用。

> 免责声明：本项目仅用于学习和个人出行信息查询。数据来源为 12306 官方公开接口，请合理控制请求频率，遵守 12306 服务条款。本工具不包含购票、登录、抢票能力。

## 功能

- 查询上海时区当前日期
- 查询城市站点和 station code
- 查询具体车站 station code / telecode 信息
- 查询直达余票
- 查询中转余票
- 查询车次经停站
- 支持 text / JSON / CSV（直达余票）输出
- 支持车次类型、时间段、排序、数量限制筛选

## 安装

### 直接从 GitHub 安装（当前可用）

```bash
npm install -g github:leeska/12306-cli
```

> npm 公共仓库中的无 scope 包名 `12306-cli` 已被其他项目占用，因此
> `npm install -g 12306-cli` 安装的不是本项目。

### 从 npm 安装

本项目发布到 npm 后，可使用 scoped 包名安装；安装后的命令仍是 `12306`：

```bash
npm install -g @leeska/12306-cli
```

### 从源码安装：

```bash
git clone https://github.com/leeska/12306-cli.git
cd 12306-cli
npm install
npm link
```

## 使用示例

```bash
12306 date
12306 stations 深圳
12306 city-code '深圳|广州'
12306 station-code '深圳北|广州南'
12306 telecode IOQ --json

12306 tickets 深圳北 广州南 --date 明天 --g --sort duration --limit 10
12306 tickets 深圳 广州 --date 2026-06-27 --filter GD --from-hour 9 --to-hour 18 --json
12306 tickets 深圳 广州 --date 明天 --g --csv

12306 interline 深圳 成都 --date 明天 --limit 10
12306 interline 深圳 成都 --date 明天 --middle 广州南 --json

12306 route G1001 --date 明天
12306 route G1001 --date 20260627 --json
```

## 筛选参数

`tickets` 和 `interline` 支持：

| 参数 | 说明 |
|---|---|
| `--filter <flags>` | 车次筛选，可组合：`G` 高铁/城际、`D` 动车、`Z` 直达特快、`T` 特快、`K` 快速、`O` 其他、`F` 复兴号、`S` 智能动车组 |
| `--g` | 等同于 `--filter G` |
| `--from-hour <hour>` | 最早出发小时，默认 0 |
| `--to-hour <hour>` | 最迟出发小时，默认 24 |
| `--sort <field>` | `startTime` / `arriveTime` / `duration` |
| `--reverse` | 逆序排序 |
| `--limit <number>` | 限制返回数量，0 表示不限；中转默认 10 |
| `--json` | 输出 JSON |
| `--csv` | 输出 CSV，仅 `tickets` 支持 |

日期支持：

- `YYYY-MM-DD`
- `YYYYMMDD`
- `今天`
- `明天`
- `后天`

## 源码参考来源 / Attribution

本项目是一个**纯 CLI 改写版本**，实现时参考并移植了以下开源项目中的 12306 查询思路、数据解析结构和部分字段映射：

- 原项目：[`Joooook/12306-mcp`](https://github.com/Joooook/12306-mcp)
- 原作者：Jok / Joooook
- 原项目许可证：MIT License，Copyright (c) 2025 Jok

本项目保留 MIT 许可证，并在 `NOTICE` 中保留来源声明。和原项目的主要差异：

- 移除了 `@modelcontextprotocol/sdk`、`mcp-http-server`、`zod` 等 MCP 相关依赖；
- 不启动 MCP stdio/HTTP server；
- 提供面向人类和脚本的 `12306` 命令行入口；
- 增加 CLI 参数解析、JSON/CSV/text 输出、相对日期处理；
- 保留对 12306 官方公开接口的查询方式。

## License

MIT
