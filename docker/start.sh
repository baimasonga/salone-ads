#!/bin/sh
# Container entrypoint (run under tini): start the malware scanner daemons,
# then the application. The app starts straight away; until clamd has loaded
# its signatures, uploads return a retryable 503 rather than blocking startup.
set -eu

mkdir -p /run/clamav
chown clamav:clamav /run/clamav /var/lib/clamav

log() { printf '{"timestamp":"%s","level":"%s","event":"%s"}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2"; }

# An update failure (mirror outage, rate limit) must never stop the app:
# clamd keeps using the signatures baked into the image.
freshclam --daemon --config-file=/etc/clamav/freshclam.conf || log warn clamav.freshclam.start_failed

(
  if clamd --config-file=/etc/clamav/clamd.conf; then log info clamav.clamd.launched
  else log error clamav.clamd.start_failed; fi
) &

exec node dist/server.cjs
