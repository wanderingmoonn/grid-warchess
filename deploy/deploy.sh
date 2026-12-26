#!/usr/bin/env bash
# 一键发布：构建 → 预压缩 → 打包 → 上传 → 远端安装 → 自检
#
# 用法：
#   bash deploy/deploy.sh                        # 默认 ubuntu@43.139.82.34
#   HOST=ubuntu@1.2.3.4 bash deploy/deploy.sh
#   bash deploy/deploy.sh --src ../_deploy       # 从别的（干净）工作区构建
#
# 为什么要有 --src：主工作区里经常有别的会话没提交的改动，直接构建会把半成品发上线。
set -euo pipefail

HOST="${HOST:-ubuntu@43.139.82.34}"
SRC="${SRC:-}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/warchess_deploy}"

while [ $# -gt 0 ]; do
  case "$1" in
    --src) SRC="$2"; shift 2 ;;
    *) echo "未知参数：$1"; exit 1 ;;
  esac
done

HERE="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="${SRC:+$(cd "$SRC" && pwd)}"
ROOT="${ROOT:-$HERE}"
cd "$ROOT"
echo "构建目录：$ROOT"

SSH_OPTS=(-o StrictHostKeyChecking=no)
[ -f "$SSH_KEY" ] && SSH_OPTS+=(-i "$SSH_KEY")

echo "== 1/5 构建 =="
npm run build:static

echo "== 2/5 预压缩 =="
node "$HERE/scripts/precompress.mjs" _publish

echo "== 3/5 打包 =="
rm -f /tmp/warchess-deploy.tar.gz
tar czf /tmp/warchess-deploy.tar.gz -C "$ROOT" _publish server src deploy package.json

echo "== 4/5 上传 =="
scp "${SSH_OPTS[@]}" -q /tmp/warchess-deploy.tar.gz "$HOST:/tmp/"

echo "== 5/5 远端安装 =="
ssh "${SSH_OPTS[@]}" "$HOST" 'bash -s' << 'REMOTE'
set -e
# root 直接用；普通用户（Lighthouse 的 ubuntu）走免密 sudo
if [ "$(id -u)" = "0" ]; then SUDO=""; else SUDO="sudo -n"; fi

$SUDO mkdir -p /opt/warchess
$SUDO tar xzf /tmp/warchess-deploy.tar.gz -C /opt/warchess

# 静态文件：先清空再铺，避免上一版的 bundle 残留
$SUDO mkdir -p /var/www/warchess
$SUDO find /var/www/warchess -mindepth 1 -delete
$SUDO cp -r /opt/warchess/_publish/. /var/www/warchess/

# 服务
$SUDO mkdir -p /var/lib/warchess
$SUDO install -m 644 /opt/warchess/deploy/warchess.service /etc/systemd/system/warchess.service
$SUDO systemctl daemon-reload
$SUDO systemctl enable warchess >/dev/null 2>&1 || true
$SUDO systemctl restart warchess

# Nginx
$SUDO mkdir -p /etc/nginx/warchess-extra
$SUDO install -m 644 /opt/warchess/deploy/nginx.conf /etc/nginx/sites-available/warchess
$SUDO ln -sf /etc/nginx/sites-available/warchess /etc/nginx/sites-enabled/warchess
$SUDO rm -f /etc/nginx/sites-enabled/default
$SUDO nginx -t >/dev/null && $SUDO systemctl reload nginx

sleep 1
echo "--- 自检 ---"
echo -n "服务: "; $SUDO systemctl is-active warchess
curl -s -o /dev/null -w 'health=%{http_code}\n' http://127.0.0.1/api/health
curl -s http://127.0.0.1/api/health; echo
REMOTE

echo "完成：http://${HOST#*@}"
