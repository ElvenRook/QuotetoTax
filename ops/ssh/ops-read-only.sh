#!/usr/bin/env bash
# SSH forced-command wrapper — the ops user's ONLY allowed entry point.
# Install on the VPS (commissioning week):
#   1. useradd -m -s /bin/bash ops
#   2. copy this script to /opt/quotetotax-ops/ops-read-only.sh (chmod 755)
#   3. in /home/ops/.ssh/authorized_keys, prefix the ops key with:
#      command="/opt/quotetotax-ops/ops-read-only.sh",no-port-forwarding,no-X11-forwarding,no-pty
# Everything the key tries to run lands here and is checked against the
# allowlist. Anything not matched is refused and logged.
set -euo pipefail

CMD="${SSH_ORIGINAL_COMMAND:-}"
LOG=/var/log/qtt-ops-ssh.log
ts() { date -u +%Y-%m-%dT%H:%M:%SZ; }

allow() { printf '%s ALLOW %s\n' "$(ts)" "$CMD" >> "$LOG"; eval "$CMD"; }
deny()  { printf '%s DENY  %s\n' "$(ts)" "$CMD" >> "$LOG"; echo "refused by ops-read-only wrapper"; exit 1; }

# Allowlist: container inventory, bounded logs, host vitals.
case "$CMD" in
  "docker ps") allow ;;
  "docker ps -a") allow ;;
  "df -h") allow ;;
  "free -m") allow ;;
  "uptime") allow ;;
  "systemctl status fail2ban") allow ;;
  "systemctl status ssh") allow ;;
  docker\ logs\ --tail\ [0-9]*\ *)
    # only logs of names that look like our stack
    name="${CMD##* }"
    case "$name" in
      *qtt*|*quotetotax*|*app*|*coolify*) allow ;;
      *) deny ;;
    esac
    ;;
  journalctl\ -n\ [0-9]*) allow ;;
  *) deny ;;
esac
