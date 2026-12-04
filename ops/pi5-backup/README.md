# Casa Salavat Pi5 Automated Backup

Runs daily at 04:15 (`casa-pi5-backup.timer`) as root and writes verified, mode `0600` archives to `/var/backups/casa-pi5/` (mode `0700`), retaining the latest 14 backups.

Included:
- `/var/lib/home-control/app.sqlite` (via SQLite online `.backup` + `PRAGMA quick_check`)
- `/var/lib/home-control/secret.key` (paired with `app.sqlite`)
- `/etc/home-control.env`, `/etc/systemd/system/home-control.service`
- `/etc/nginx/snippets/home-control.conf`, `/etc/nginx/conf.d/home-control-limits.conf`
- `/etc/fleet-telemetry/` and `/opt/fleet-telemetry/{docker-compose.yml,ft-firewall.sh}`

Note: These archives contain secrets (Fernet key, environment file, MQTT CA). Never publish them or copy them into `dist/`.
