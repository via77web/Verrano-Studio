#!/usr/bin/env bash
# Runs when the VERRANO Dock icon is clicked. Installed into VERRANO.app by install-dock-app.sh.
set -uo pipefail

# A script-only app can be started under Rosetta on Apple Silicon; Node would then run as x64 and
# miss the arm64 Supabase CLI. Re-launch natively.
if [[ "$(sysctl -n sysctl.proc_translated 2>/dev/null)" == "1" ]]; then
  exec arch -arm64 /bin/bash "$0" "$@"
fi

REPO="__REPO__"
URL="http://127.0.0.1:3000"
LOGS="$HOME/Library/Logs/VERRANO"
RUN="$HOME/Library/Application Support/VERRANO"
mkdir -p "$LOGS" "$RUN"

# Apps opened from the Dock get a minimal PATH: add Homebrew, Docker and nvm locations.
export PATH="/opt/homebrew/opt/ffmpeg-full/bin:/opt/homebrew/bin:/usr/local/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"
if [[ -s "$HOME/.nvm/nvm.sh" ]]; then source "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; fi

notify() { osascript -e "display notification \"$1\" with title \"VERRANO\"" >/dev/null 2>&1 || true; }
fail() {
  osascript -e "display dialog \"$1\n\nLogs: ~/Library/Logs/VERRANO\" with title \"VERRANO\" buttons {\"OK\"} default button 1 with icon stop" >/dev/null 2>&1
  exit 1
}
alive() { [[ -f "$RUN/$1.pid" ]] && kill -0 "$(cat "$RUN/$1.pid")" 2>/dev/null; }
listening() { lsof -nP -iTCP:3000 -sTCP:LISTEN >/dev/null 2>&1; }

[[ -d "$REPO" ]] || fail "The VERRANO folder was moved or deleted ($REPO). Run npm run app:install again from its new location."
cd "$REPO" || exit 1
command -v node >/dev/null || fail "Node.js was not found. Install Node 22+ and try again."
command -v ffmpeg >/dev/null || notify "FFmpeg is not installed: exports and the test provider need it (brew install ffmpeg-full)."

# Already running? Just open the window.
if listening && alive worker; then
  open "$URL"; exit 0
fi

notify "Starting the studio…"

# 1. Docker + local Supabase
if ! docker info >/dev/null 2>&1; then
  open -ga Docker
  for _ in $(seq 1 90); do docker info >/dev/null 2>&1 && break; sleep 2; done
  docker info >/dev/null 2>&1 || fail "Docker Desktop did not start. Open Docker, wait for it to say Running, then click VERRANO again."
fi
npx supabase start -x realtime,imgproxy,studio,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta \
  >> "$LOGS/supabase.log" 2>&1 || fail "Local Supabase did not start. See supabase.log."

# 2. Web app (production build) and worker
if ! listening; then
  [[ -d .next ]] || npm run build >> "$LOGS/web.log" 2>&1 || fail "Building the app failed. See web.log."
  # VERRANO_LOCAL: this production server runs on this Mac only, so the free test provider may stay on.
  # -H 127.0.0.1 keeps it off the local network.
  VERRANO_LOCAL=true nohup npm run start -- -p 3000 -H 127.0.0.1 >> "$LOGS/web.log" 2>&1 &
  echo $! > "$RUN/web.pid"
fi
if ! alive worker; then
  VERRANO_LOCAL=true nohup npm run worker >> "$LOGS/worker.log" 2>&1 &
  echo $! > "$RUN/worker.pid"
fi

# 3. Wait for the app, then open it
for _ in $(seq 1 60); do
  code=$(curl -s -o /dev/null -w "%{http_code}" "$URL/login" || true)
  [[ "$code" == "200" ]] && break
  sleep 1
done
[[ "$code" == "200" ]] || fail "The app did not start on $URL. See web.log."

# Open in the default browser (or in the Safari web app if you added one with File → Add to Dock).
open "$URL"
