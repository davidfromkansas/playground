#!/usr/bin/env bash
# Runs Snowglobe in its own Python environment (created on first use).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV="${SNOWGLOBE_HOME:-$HOME/.cache/snowglobe}/venv"
PY="$VENV/bin/python"
if [ ! -x "$PY" ] || [ "$HERE/requirements.txt" -nt "$VENV/.installed" ]; then
  echo "[splat] setting up Python environment in $VENV (one time, a few minutes) ..." >&2
  mkdir -p "$(dirname "$VENV")"
  if command -v uv >/dev/null 2>&1; then
    [ -x "$PY" ] || uv venv -q --python 3.12 "$VENV" 2>/dev/null || uv venv -q "$VENV"
    VIRTUAL_ENV="$VENV" uv pip install -q -r "$HERE/requirements.txt"
  else
    PYBIN="$(command -v python3.12 || command -v python3.11 || command -v python3)"
    [ -x "$PY" ] || "$PYBIN" -m venv "$VENV"
    "$PY" -m pip install -q --upgrade pip
    "$PY" -m pip install -q -r "$HERE/requirements.txt"
  fi
  touch "$VENV/.installed"
fi
exec "$PY" "$HERE/splat.py" "$@"
