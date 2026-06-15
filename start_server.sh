#!/bin/bash

# Token Usage Viewer - 启动脚本
# 同时启动后端 Express 服务器和前端 Vite 开发服务器

set -e

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

echo "🚀 启动 Token Usage Viewer..."
echo "📁 项目目录：$PROJECT_DIR"

# 检查 .env 文件
if [ ! -f ".env" ]; then
    echo "⚠️  警告：.env 文件不存在，数据同步可能无法工作"
fi

# 启动后端服务器（后台运行）
echo "🔧 启动后端服务器 (端口 3001)..."
npm run server &
BACKEND_PID=$!

# 等待后端启动
sleep 2

# 启动前端开发服务器
echo "🎨 启动前端开发服务器 (端口 5173)..."
npm run dev

# 清理函数
cleanup() {
    echo ""
    echo "🛑 正在关闭服务器..."
    kill $BACKEND_PID 2>/dev/null || true
    exit 0
}

# 注册信号处理
trap cleanup INT TERM EXIT

# 等待前端进程
wait
