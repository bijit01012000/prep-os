#!/bin/bash
# PrepOS Bot bridge launcher: installs cloudflared if needed, keeps the Mac awake, restarts the bridge if it dies.
# Usage:  ./tools/prepos-bot-bridge/start.sh        (Ctrl-C to stop; the bot goes offline within seconds)
set -uo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"

[ -f "$DIR/.env" ] || { echo "Missing $DIR/.env — copy .env.example to .env and fill it in (docs/BOT.md)."; exit 1; }
command -v node >/dev/null || { echo "node not found (install Node 18+)."; exit 1; }
command -v claude >/dev/null || grep -q '^CLAUDE_BIN=' "$DIR/.env" || { echo "claude (Claude Code CLI) not found — install it and run 'claude' once to sign in."; exit 1; }

if ! command -v cloudflared >/dev/null && [ ! -x "$DIR/bin/cloudflared" ]; then
  if command -v brew >/dev/null && [ "${NO_BREW:-}" != "1" ]; then
    echo "Installing cloudflared with Homebrew…"; brew install cloudflared || exit 1
  else
    case "$(uname -m)" in arm64) ARCH=arm64 ;; *) ARCH=amd64 ;; esac
    echo "Downloading the official cloudflared binary into $DIR/bin/ …"
    mkdir -p "$DIR/bin" && curl -fsSL "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-$ARCH.tgz" | tar -xz -C "$DIR/bin" || {
      echo "Download failed. Install manually: brew install cloudflared"; exit 1; }
    chmod +x "$DIR/bin/cloudflared"
  fi
fi

trap 'echo; echo "Stopped."; exit 0' INT TERM
while true; do
  # caffeinate -i: the Mac doesn't idle-sleep while the bridge runs (closing the lid still sleeps it).
  caffeinate -i node "$DIR/bridge.mjs"
  code=$?
  [ $code -eq 0 ] && exit 0          # clean stop (Ctrl-C / SIGTERM)
  echo "bridge exited with $code — restarting in 5 s (Ctrl-C to stop)"; sleep 5
done
