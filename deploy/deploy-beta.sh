#!/usr/bin/env bash
# 一键发布测试服（隐藏随机路径 + 独立后端 8788 + 独立数据目录 /var/lib/warchess-beta）
#
# 用法：
#   bash deploy/deploy-beta.sh                       # 复用远端 /etc/warchess/beta-slug（首次自动随机生成）
#   BETA_SLUG=beta-custom99 bash deploy/deploy-beta.sh  # 指定/轮换测试服隐藏路径
set -euo pipefail

HOST="${HOST:-ubuntu@43.139.82.34}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/warchess_deploy}"
BETA_SLUG="${BETA_SLUG:-}"

HERE="$(cd "$(dirname "$0")/.." && pwd)"
cd "$HERE"

SSH_OPTS=(-o StrictHostKeyChecking=no)
[ -f "$SSH_KEY" ] && SSH_OPTS+=(-i "$SSH_KEY")

if [ -z "$BETA_SLUG" ]; then
  BETA_SLUG="$(ssh "${SSH_OPTS[@]}" "$HOST" '
    if [ "$(id -u)" = "0" ]; then SUDO=""; else SUDO="sudo -n"; fi
    $SUDO mkdir -p /etc/warchess
    if [ ! -s /etc/warchess/beta-slug ]; then
      slug="beta-$(openssl rand -hex 4)"
      echo "$slug" | $SUDO tee /etc/warchess/beta-slug >/dev/null
    fi
    cat /etc/warchess/beta-slug
  ' | tr -d '\r\n')"
fi

echo "测试服路径：/${BETA_SLUG}/"

echo "== 1/5 构建测试服静态产物 =="
WARCHESS_CHANNEL=beta WARCHESS_API_PREFIX="/${BETA_SLUG}" npm run build:beta

echo "== 2/5 预压缩 =="
node "$HERE/scripts/precompress.mjs" _publish_beta

echo "== 3/5 打包 =="
rm -f /tmp/warchess-beta-deploy.tar.gz
tar czf /tmp/warchess-beta-deploy.tar.gz -C "$HERE" _publish_beta server src deploy package.json

echo "== 4/5 上传 =="
scp "${SSH_OPTS[@]}" -q /tmp/warchess-beta-deploy.tar.gz "$HOST:/tmp/"

echo "== 5/5 远端安装测试服 =="
ssh "${SSH_OPTS[@]}" "$HOST" "BETA_SLUG='$BETA_SLUG' bash -s" << 'REMOTE'
set -e
if [ "$(id -u)" = "0" ]; then SUDO=""; else SUDO="sudo -n"; fi

$SUDO mkdir -p /etc/warchess /etc/nginx/warchess-extra
echo "$BETA_SLUG" | $SUDO tee /etc/warchess/beta-slug >/dev/null

$SUDO mkdir -p /opt/warchess-beta
$SUDO tar xzf /tmp/warchess-beta-deploy.tar.gz -C /opt/warchess-beta

$SUDO mkdir -p /var/www/warchess-beta
$SUDO find /var/www/warchess-beta -mindepth 1 -delete
$SUDO cp -r /opt/warchess-beta/_publish_beta/. /var/www/warchess-beta/

$SUDO mkdir -p /var/lib/warchess-beta
$SUDO install -m 644 /opt/warchess-beta/deploy/warchess-beta.service /etc/systemd/system/warchess-beta.service
$SUDO systemctl daemon-reload
$SUDO systemctl enable warchess-beta >/dev/null 2>&1 || true
$SUDO systemctl restart warchess-beta

sed "s/__BETA_SLUG__/${BETA_SLUG}/g" /opt/warchess-beta/deploy/nginx-beta.conf.template \
  | $SUDO tee /etc/nginx/warchess-extra/beta.conf >/dev/null
$SUDO nginx -t >/dev/null && $SUDO systemctl reload nginx

sleep 1
echo "--- 测试服自检 ---"
echo -n "服务: "; $SUDO systemctl is-active warchess-beta
curl -s -o /dev/null -w 'health=%{http_code}\n' "http://127.0.0.1/${BETA_SLUG}/api/health"
curl -s "http://127.0.0.1/${BETA_SLUG}/api/health"; echo
curl -s -o /dev/null -w 'page=%{http_code}\n' "http://127.0.0.1/${BETA_SLUG}/"
REMOTE

echo "完成：http://${HOST#*@}/${BETA_SLUG}/"
