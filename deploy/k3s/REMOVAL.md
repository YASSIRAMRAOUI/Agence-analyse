# Retiring the k3s install (old Contabo server)

On 2026-11-16 agence-analyse moved to the shared netcup server
(`deploy/shared-host/`, Compose behind the host's Caddy). The old install on
the Contabo server (`ssh oswa-vps`, 62.171.131.141) stays one week as a
fallback: its app runs, its data is frozen as of the switch (2026-11-16 12:29
UTC), its deploy timer is stopped and disabled. Nothing below has been run.

## Rollback (during the fallback week)

The new server's data is the reference since the switch: copy it back first.

1. On the new server: `cd /opt/agence-analyse/deploy/shared-host && bash backup.sh`
   and copy the newest `backups/agence-*.sql.gz` to the old server.
2. On the old server, replace its data with it:
   `kubectl -n agence-analyse scale deploy/app --replicas=0`, recreate the
   database (`kubectl -n agence-analyse exec deploy/postgres -- dropdb -U agenc agenc`,
   then `createdb -U agenc agenc`), restore
   (`gunzip -c <file> | kubectl -n agence-analyse exec -i deploy/postgres -- psql -U agenc -d agenc`),
   `kubectl -n agence-analyse scale deploy/app --replicas=1`.
3. Cloudflare: A record `agence` back to **62.171.131.141** (DNS only, TTL 300).
4. On the new server: `systemctl stop agence-deploy.timer`, so that only one
   server deploys.

## Removal (from 2026-11-23, once the new server has run a week without problem)

On the old server, as root. Each step only touches agence-analyse.

1. Last backup, kept off the server:
   `cd /opt/agence-analyse/deploy && bash k3s/backup.sh`, then copy
   `backups/` to the new server or a laptop.
2. Timers and cron:
   ```bash
   systemctl disable --now agence-deploy.timer
   rm /etc/systemd/system/agence-deploy.timer /etc/systemd/system/agence-deploy.service
   systemctl daemon-reload
   crontab -l | grep -v agence-backup | crontab -
   ```
3. The namespace (app, PostgreSQL and its volume, ingress, middlewares,
   certificate, secrets): `kubectl delete namespace agence-analyse`.
4. The ClusterIssuer that only agence-analyse used, after checking again that
   no certificate refers to it:
   ```bash
   kubectl get certificate -A -o jsonpath='{range .items[*]}{.spec.issuerRef.name}{"\n"}{end}' | grep -x letsencrypt-prod
   kubectl delete clusterissuer letsencrypt-prod
   kubectl -n cert-manager delete secret letsencrypt-prod-account
   ```
   **Keep cert-manager itself**: Oswa's certificates (`letsencrypt-production`) depend on it.
5. Images: `k3s crictl images | grep agence-analyse-app`, then `k3s crictl rmi <each>`;
   the tool image used to hash the login:
   `k3s ctr -n agence-tools images rm docker.io/library/caddy:2-alpine && k3s ctr namespaces rm agence-tools`.
6. BuildKit (installed for agence-analyse only; check `ss -xp | grep buildkitd` first):
   ```bash
   systemctl disable --now buildkit
   rm /etc/systemd/system/buildkit.service && systemctl daemon-reload
   rm /usr/local/bin/buildctl /usr/local/bin/buildkitd /usr/local/bin/buildkit-runc
   rm -rf /var/lib/buildkit /run/buildkit
   ```
7. Files: `rm -rf /opt/agence-analyse /etc/agence-analyse /var/log/agence-*.log`.
8. GitHub: delete the deploy key "agence-analyse deploy (oswa-vps)" in the
   repository's Settings → Deploy keys (keep "agence-analyse deploy (netcup)").
