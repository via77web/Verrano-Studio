#!/usr/bin/env bash
# Stops the VERRANO web app and worker started by the Dock icon. Add --all to stop local Supabase too.
set -uo pipefail
RUN="$HOME/Library/Application Support/VERRANO"
for p in web worker; do
  if [[ -f "$RUN/$p.pid" ]]; then
    pid="$(cat "$RUN/$p.pid")"
    pkill -TERM -P "$pid" 2>/dev/null; kill -TERM "$pid" 2>/dev/null
    rm -f "$RUN/$p.pid"
    echo "stopped $p"
  fi
done
if [[ "${1:-}" == "--all" ]]; then
  cd "$(dirname "$0")/../.." && npx supabase stop
fi
