#!/bin/bash
# Token Usage Viewer 数据同步脚本
# 用于 cron 定时任务

# 设置 PATH，包含 nvm 的 bin 目录
export PATH="/home/dengnianchen/.nvm/versions/node/v22.22.2/bin:$PATH"

# 切换到项目目录
cd /home/dengnianchen/projects/token_usage_viewer

# 加载环境变量
if [ -f .env ]; then
  export $(cat .env | grep -v '^#' | xargs)
fi

# 执行同步
npx tsx sync.ts
