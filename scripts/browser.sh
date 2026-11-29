#!/usr/bin/env bash
# Navegador propio para LinkedIn con playwright-cli (CLI, no MCP). Ver docs/browser-profile.md.
# Uso: browser.sh login | open [url de linkedin.com] | status | close
# JOBHUNTER_DRY_RUN=1 solo imprime el comando.
set -u
# shellcheck source=lib/env.sh
source "$(dirname "$0")/lib/env.sh"
cd "$ROOT" || exit 1

case "$PROFILE_DIR" in
  *"/Library/Application Support/Google/Chrome"* | *"/.config/google-chrome"* | *"/Google/Chrome/User Data"*)
    echo "error: JOBHUNTER_PROFILE_DIR apunta a tu Chrome personal. Usa un perfil dedicado." >&2
    exit 1 ;;
esac

open_url() {
  case "$1" in
    https://www.linkedin.com/*) ;;
    *) echo "error: solo se abren URLs de https://www.linkedin.com/" >&2; exit 1 ;;
  esac
  [ "$DRY_RUN" = 1 ] || mkdir -p "$PROFILE_DIR"
  run playwright-cli -s="$SESSION_NAME" open "$1" --headed "--profile=$PROFILE_DIR"
}

case "${1:-}" in
  login)
    open_url "https://www.linkedin.com/login"
    echo "Inicia sesión a mano en la ventana (el agente nunca escribe tu contraseña) y avisa cuando termines." ;;
  open) open_url "${2:-https://www.linkedin.com/in/me/}" ;;
  status) run playwright-cli list ;;
  close) run playwright-cli -s="$SESSION_NAME" close ;;
  *) echo "uso: browser.sh login | open [url] | status | close" >&2; exit 2 ;;
esac
