#!/usr/bin/env bash
# Starts BugLens on macOS or Linux: AI service (8000), backend (8080) and web app (5173).
# Logs go to .logs/. Press Ctrl+C to stop everything.
set -uo pipefail
cd "$(dirname "$0")"
ROOT="$(pwd)"

missing=0
need() { command -v "$1" >/dev/null 2>&1 || { echo "  [missing] $2"; missing=1; }; }
need java "Java 17 or newer: https://adoptium.net"
need python3 "Python 3.11 or newer: https://www.python.org/downloads/"
need npm "Node.js 20 or newer: https://nodejs.org"
if [ "$missing" = 1 ]; then echo "Install what is missing, then run ./start.sh again."; exit 1; fi
if ! python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)'; then
  echo "  [missing] Python 3.11 or newer (found $(python3 --version))"; exit 1
fi

MVN=mvn
if ! command -v mvn >/dev/null 2>&1; then
  MVN="$ROOT/.tools/apache-maven-3.9.9/bin/mvn"
  if [ ! -x "$MVN" ]; then
    echo "Maven is not installed. Downloading Maven 3.9.9 into .tools (one time, about 9 MB)..."
    mkdir -p .tools
    curl -fsSL https://archive.apache.org/dist/maven/maven-3/3.9.9/binaries/apache-maven-3.9.9-bin.tar.gz | tar -xz -C .tools || {
      echo "Could not download Maven. Install it from https://maven.apache.org/download.cgi"; exit 1; }
  fi
fi

mkdir -p .logs
[ -f ai-service/.env ] || { [ -f ai-service/.env.example ] && cp ai-service/.env.example ai-service/.env; }
trap 'echo; echo "Stopping BugLens..."; kill 0' EXIT INT TERM

echo "Starting the AI service (log: .logs/ai-service.log)"
( cd ai-service && { [ -x .venv/bin/python ] || python3 -m venv .venv; } \
  && .venv/bin/python -m pip install --disable-pip-version-check -q -r requirements.txt \
  && exec .venv/bin/python -m uvicorn app.main:app --port 8000 ) > .logs/ai-service.log 2>&1 &

echo "Starting the backend (log: .logs/backend.log). The first run downloads libraries and can take several minutes."
( cd backend && exec "$MVN" spring-boot:run ) > .logs/backend.log 2>&1 &

echo "Starting the web app (log: .logs/frontend.log)"
( cd frontend && { [ -d node_modules ] || npm install; } && exec npm run dev ) > .logs/frontend.log 2>&1 &

printf "Waiting for the backend"
for _ in $(seq 1 300); do
  if curl -sf http://localhost:8080/api/system/status >/dev/null 2>&1; then
    echo; echo; echo "BugLens is running: http://localhost:5173  (Ctrl+C to stop)"
    (command -v open >/dev/null && open http://localhost:5173) || (command -v xdg-open >/dev/null && xdg-open http://localhost:5173) || true
    wait
    exit 0
  fi
  printf "."; sleep 3
done
echo; echo "The backend did not start within 15 minutes. See .logs/backend.log"
exit 1
