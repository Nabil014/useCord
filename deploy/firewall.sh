#!/bin/sh
# Opens only what useCord needs, on Ubuntu or Debian with ufw. Run with sudo.
set -eu
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH          # Without this the server would lock you out.
ufw allow 80/tcp           # certificates and redirect to HTTPS
ufw allow 443/tcp          # web, chat, signaling and TURN over TLS
ufw allow 443/udp          # TURN
ufw allow 7881/tcp         # WebRTC over TCP
ufw allow 50000:60000/udp  # WebRTC
ufw --force enable
ufw status
