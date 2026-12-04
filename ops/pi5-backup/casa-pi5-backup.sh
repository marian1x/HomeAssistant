#!/bin/sh
# Daily verified backup of Casa Salavat Pi5 private state and config.
# Keeps the latest 14 archives in /var/backups/casa-pi5 (mode 0700, root only).
# Uses SQLite online backup API + PRAGMA quick_check + gzip verification.
set -eu
umask 077

DEST=/var/backups/casa-pi5
KEEP=14
STAMP=$(date +%Y%m%d-%H%M%S)
STAGE=$(mktemp -d /tmp/casa-pi5-backup.XXXXXX)
trap 'rm -rf "$STAGE"' EXIT

mkdir -p "$DEST"
chmod 0700 "$DEST"

# 1. Online SQLite backup + paired Fernet key
if [ -f /var/lib/home-control/app.sqlite ]; then
  mkdir -p "$STAGE/var-lib-home-control"
  sqlite3 /var/lib/home-control/app.sqlite ".timeout 5000" ".backup '$STAGE/var-lib-home-control/app.sqlite'"
  CHECK=$(sqlite3 "$STAGE/var-lib-home-control/app.sqlite" "PRAGMA quick_check;")
  if [ "$CHECK" != "ok" ]; then
    echo "casa-pi5-backup: sqlite quick_check failed: $CHECK" >&2
    exit 1
  fi
  [ -f /var/lib/home-control/secret.key ] && cp -p /var/lib/home-control/secret.key "$STAGE/var-lib-home-control/"
fi

# 2. Service config, nginx snippets, and Fleet Telemetry config
mkdir -p "$STAGE/etc"
for p in /etc/home-control.env /etc/systemd/system/home-control.service \
         /etc/nginx/snippets/home-control.conf /etc/nginx/conf.d/home-control-limits.conf; do
  [ -f "$p" ] && cp -p "$p" "$STAGE/etc/"
done
if [ -d /etc/fleet-telemetry ]; then
  cp -a /etc/fleet-telemetry "$STAGE/etc/fleet-telemetry"
fi
if [ -d /opt/fleet-telemetry ]; then
  mkdir -p "$STAGE/opt-fleet-telemetry"
  for p in /opt/fleet-telemetry/docker-compose.yml /opt/fleet-telemetry/ft-firewall.sh; do
    [ -f "$p" ] && cp -p "$p" "$STAGE/opt-fleet-telemetry/"
  done
fi

ARCHIVE="$DEST/casa-pi5-$STAMP.tar.gz"
tar -C "$STAGE" -czf "$ARCHIVE" .
gzip -t "$ARCHIVE"
chmod 0600 "$ARCHIVE"

# 3. Retain latest $KEEP verified backups (delete only after new archive is verified)
ls -1t "$DEST"/casa-pi5-*.tar.gz 2>/dev/null | tail -n +$((KEEP + 1)) | while IFS= read -r old; do
  rm -f -- "$old"
done

echo "casa-pi5-backup: ok $ARCHIVE ($(stat -c%s "$ARCHIVE") bytes)"
