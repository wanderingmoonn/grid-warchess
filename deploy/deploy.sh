#!/usr/bin/env bash
# 一键发布：构建 → 预压缩 → 打包 → 上传 → 远端安装 → 重启
#
# 用法：
#   bash deploy/deploy.sh                 # 默认 43.139.82.34
#   HOST=root@1.2.3.4 bash deploy/deploy.sh
#
# 会在同一个包体里带上静态文件和 server/，只传一次、只问一次密码。
set -euo pipefail

HOST="${HOST:-root@43.139.82.34}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "== 1/5 构建 =="
npm run build:static

echo "== 2/5 预压缩 =="
node scripts/precompress.mjs _publish

echo "== 3/5 打包 =="
rm -f /tmp/warchess-deploy.tar.gz
tar czf /tmp/warchess-deploy.tar.gz \
  --exclude='*.map' \
  -C "$ROOT" _publish server deploy

echo "== 4/5 上传 =="
scp /tmp/warchess-deploy.tar.gz "$HOST:/tmp/"

echo "== 5/5 远端安装 =="
ssh "$HOST" 'bash -s' << 'REMOTE'
set -e
mkdir -p /opt/warchess
tar xzf /tmp/warchess-deploy.tar.gz -C /opt/warchess

# 静态文件
mkdir -p /var/www/warchess
cp -r /opt/warchess/_publish/. /var/www/warchess/

# 服务
install -m 644 /opt/warchess/deploy/warchess.service /etc/systemd/system/warchess.service
mkdir -p /var/lib/warchess
systemctl daemon-reload
systemctl enable warchess >/dev/null 2>&1 || true
systemctl restart warchess

# Nginx（首次会覆盖一份最小配置；已有自定义的就跳过）
install -m 644 /opt/warchess/deploy/nginx.conf /etc/nginx/sites-available/warchess
ln -sf /etc/nginx/sites-available/warchess /etc/nginx/sites-enabled/warchess
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

sleep 1
echo "--- 自检 ---"
curl -s -o /dev/null -w 'health %{http_code}\n' http://127.0.0.1/api/health
curl -s http://127.0.0.1/api/health; echo
systemctl is-active warchess
REMOTE

echo "完成：http://43.139.82.34"
