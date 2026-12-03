#!/usr/bin/env bash
# OpenFlux installer: curl -fsSL https://raw.githubusercontent.com/YOURNAME/openflux/main/install.sh | bash
set -euo pipefail
REPO="${OPENFLUX_REPO:-https://github.com/YOURNAME/openflux.git}"
DIR="${OPENFLUX_DIR:-$HOME/openflux}"

command -v docker >/dev/null || { echo "Installing Docker..."; curl -fsSL https://get.docker.com | sh; }
command -v git >/dev/null || { echo "Please install git first."; exit 1; }

if [ -d "$DIR/.git" ]; then git -C "$DIR" pull --ff-only; else git clone "$REPO" "$DIR"; fi
cd "$DIR"

if [ ! -f .env ]; then
  PASS="$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 16)"
  printf 'ADMIN_USER=admin\nADMIN_PASSWORD=%s\nSECRET=%s\n' "$PASS" "$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')" > .env
  echo "Admin password saved to $DIR/.env"
fi

docker compose up -d --build
IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo "OpenFlux is running: http://${IP:-localhost}:8080  (user: admin, password in $DIR/.env)"
