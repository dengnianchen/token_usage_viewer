# Token Usage Viewer

LLM API Token 用量可视化面板，用于追踪和分析 [Boyue](http://35.220.164.252:3888) 平台的 API 调用消耗。

## 功能

- **用量概览** — 总额度、已用额度、剩余额度一目了然
- **趋势图表** — 按模型堆叠的面积图，直观展示各模型的花费占比
- **模型分布** — 饼图 + 柱状图 + 表格，多维度分析各模型的 token 消耗和响应耗时
- **日志查询** — 分页展示所有 API 调用记录，支持按时间范围筛选
- **数据同步** — 支持 cron 定时同步和手动触发，数据持久化在本地 SQLite

## 技术栈

| 层 | 技术 |
|---|------|
| 前端 | React 19 · TypeScript · Tailwind CSS v4 · Recharts |
| 构建 | Vite 6 |
| 后端 | Express 5 · better-sqlite3 |
| 运行时 | Node.js · tsx |

## 快速开始

```bash
# 安装依赖
npm install

# 配置环境变量
echo 'BOYUE_KEY=your_api_key_here' > .env

# 启动开发环境（前后端同时启动）
./start_server.sh
```

- 前端：http://localhost:5173
- 后端：http://localhost:3001

## 数据同步

```bash
# 手动同步
./sync.sh

# 或通过 API 触发
curl -X POST http://localhost:3001/api/sync/trigger
```

定时同步（每 10 分钟）可通过 UI 中的开关启用，或手动添加 cron：

```bash
*/10 * * * * /path/to/sync.sh >> /path/to/sync.log 2>&1
```

## 生产部署

```bash
npm run build
npm run server  # Express 同时提供 API 和静态文件
```

## License

MIT
