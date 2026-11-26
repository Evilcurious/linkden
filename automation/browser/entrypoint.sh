#!/usr/bin/env bash
# Brings up a virtual desktop, a VNC server and the Jober browser API.
set -euo pipefail

DISPLAY_NUM="${DISPLAY_NUM:-99}"
SCREEN_GEOMETRY="${SCREEN_GEOMETRY:-1440x900x24}"
export DISPLAY=":${DISPLAY_NUM}"

echo "[jober] starting Xvfb ${DISPLAY} at ${SCREEN_GEOMETRY}"
Xvfb "${DISPLAY}" -screen 0 "${SCREEN_GEOMETRY}" -ac +extension RANDR -nolisten tcp &
XVFB_PID=$!

# Wait for the display to exist before starting anything that needs it.
for _ in $(seq 1 40); do
  if xdpyinfo -display "${DISPLAY}" >/dev/null 2>&1; then break; fi
  sleep 0.25
done

echo "[jober] starting window manager"
fluxbox >/tmp/fluxbox.log 2>&1 &

VNC_ARGS=(-display "${DISPLAY}" -forever -shared -rfbport 5900 -noxdamage -repeat -quiet)
if [[ -n "${VNC_PASSWORD:-}" ]]; then
  echo "[jober] VNC password protection enabled"
  VNC_ARGS+=(-passwd "${VNC_PASSWORD}")
else
  echo "[jober] WARNING: no VNC_PASSWORD set — the live desktop is unauthenticated."
  echo "[jober]          Keep port 8080 on a private network or set VNC_PASSWORD."
  VNC_ARGS+=(-nopw)
fi

echo "[jober] starting x11vnc on 5900"
x11vnc "${VNC_ARGS[@]}" >/tmp/x11vnc.log 2>&1 &

cleanup() {
  echo "[jober] shutting down"
  kill "${XVFB_PID}" 2>/dev/null || true
  pkill -f x11vnc 2>/dev/null || true
  pkill -f fluxbox 2>/dev/null || true
}
trap cleanup EXIT TERM INT

echo "[jober] starting browser API on ${PORT:-8080}"
exec node server.mjs
