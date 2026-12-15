# Deploying to Uberspace

> **Updating the live app? Use [UPDATE.md](../UPDATE.md).** The live server (Uberspace 7) runs from a git clone in `~/apps/gantt`, with its data in `~/apps/gantt-data`.

The app is a Node 22 server (SvelteKit, adapter-node) with one SQLite file. On Uberspace it runs as a user service behind the Uberspace web backend, which terminates HTTPS. There is no Docker.

Commands below were checked against the Uberspace manuals on 13 Dec 2026: U7 at <https://u7manual.uberspace.de/> and U8 at <https://u8manual.uberspace.de/>. **U7 and U8 differ**, and the deploy script handles both. `manual.uberspace.de` now redirects to the U7 manual, which asks users to move to U8.

| | Uberspace 7 | Uberspace 8 |
|---|---|---|
| Node 22 | `uberspace tools version use node 22` (default 22) | `uberspace tool nodejs version set 22` (default is **24**) |
| Web backend | `uberspace web backend set /gantt --http --port 4100` | `uberspace web backend add /gantt port 4100 --force` |
| Service | supervisord: `~/etc/services.d/gantt.ini`, `supervisorctl reread/update/restart/status` | systemd user unit: `uberspace service add …`, `systemctl --user restart gantt.service` |
| Service logs | `supervisorctl tail gantt` / `~/logs/` | `journalctl --user --unit gantt` |
| Cron | `crontab -e`; cron does not read `.bash_profile`, so use absolute paths | same |

On both versions the app must listen on `0.0.0.0` or `::`; `127.0.0.1` does not work. The env file sets `HOST=0.0.0.0`.

## Layout on the server

```
~/apps/gantt/         the app: build/, scripts/, src/lib/ (for the CLI scripts), migrations/, seed/, node_modules/
~/gantt-data/         outside the web root, chmod 700
  app.env             settings (chmod 600): DATABASE_PATH, PORT, ORIGIN, …
  gantt.sqlite        the database
  backups/            nightly copies, 14 days
~/logs/gantt-backup.log
```

## First deploy

1. On your computer, copy `deploy.config.example.json` to `deploy.config.json` (it is git-ignored) and fill it in:
   - `host`: `USERNAME@HOSTNAME.uberspace.de`, from the dashboard's datasheet
   - `uberspace`: `7` or `8`
   - `origin`: the public domain without a path, for example `https://USERNAME.uber.space`. It must match exactly: SvelteKit uses it for CSRF checks, and it is the base of invite and feed links.
   - `basePath`: the path below the domain, for example `/gantt` for `https://USERNAME.uber.space/gantt`; leave it empty to use the domain root. It is fixed at build time: after changing it, rebuild and set the web backend again. If you build by hand, use `BASE_PATH=gantt npm run build`. Invite and feed links that people already have stop working when it changes.
   - `port`: a free port between 1024 and 65535 (default 4100)
2. Make sure `ssh USERNAME@HOSTNAME.uberspace.de` works with your key (dashboard, or `uberspace ssh key add` on U8).
3. Run, from PowerShell or Git Bash:
   ```
   npm run deploy -- --setup --seed
   ```
   This will:
   1. build the app and upload it (rsync if you have it, otherwise tar over ssh);
   2. pin Node 22 and write `~/gantt-data/app.env` (only if it does not exist yet);
   3. install production dependencies with `npm ci --omit=dev --ignore-scripts`. better-sqlite3 brings a prebuilt binary for linux-x64, but it needs glibc 2.29 and **does not load on Uberspace 7**: there it must be compiled, see [UPDATE.md](../UPDATE.md);
   4. run the migrations, then load the seed plan (`--seed`);
   5. create and start the service, point the web backend at the port, and add the backup cron line;
   6. restart and check that the sign-in page answers.
4. Create the first admin. The password is typed at a prompt and never passed on the command line:
   ```
   ssh -t USERNAME@HOSTNAME.uberspace.de 'cd apps/gantt && node --env-file=$HOME/gantt-data/app.env --experimental-strip-types --no-warnings scripts/create-admin.ts'
   ```
5. Sign in, then go to **Admin → Access & privacy**:
   - Enter the privacy contact (a role or shared address).
   - Look at "Login protection behind the web proxy". The Uberspace manuals do not say whether the proxy forwards the client address. If the page shows that `X-Forwarded-For` arrives, add `ADDRESS_HEADER=X-Forwarded-For` and `XFF_DEPTH=1` to `~/gantt-data/app.env`, then redeploy or restart the service. Until then, logins are rate-limited per username only, which is safe.
6. Optional: run `npm run deploy -- --dry-run` first, to see every command without running it.

## Later deploys

Not for the current live server: see [UPDATE.md](../UPDATE.md).

```
npm run deploy
```

This builds, uploads, runs `npm ci` and the migrations, and restarts the service. It does not touch the database (apart from new migrations), `app.env`, or the backups.

## Backups

Every night at 03:15, cron runs `scripts/backup.ts`. It uses SQLite's online backup API, which gives the same result as `sqlite3 gantt.sqlite ".backup file"`; the manuals do not confirm that the `sqlite3` CLI is installed. Each copy is checked with `PRAGMA integrity_check`. Copies older than 14 days are deleted (set `BACKUP_KEEP_DAYS` in `app.env` to change this).

- Check: `crontab -l` and `tail ~/logs/gantt-backup.log`
- Run by hand: `cd ~/apps/gantt && node --env-file=$HOME/gantt-data/app.env --experimental-strip-types --no-warnings scripts/backup.ts`
- Restore:
  1. stop the service;
  2. `cp ~/gantt-data/backups/gantt-YYYY-MM-DD.sqlite ~/gantt-data/gantt.sqlite`, then delete any `gantt.sqlite-wal` and `gantt.sqlite-shm` files;
  3. start the service.

Uberspace's own backups also cover the home directory. Note that `~/logs` is excluded from them.

## Operations

- **Status:** `supervisorctl status gantt` (U7) or `systemctl --user status gantt.service` (U8)
- **Logs:** `supervisorctl tail gantt stderr` (U7) or `journalctl --user --unit gantt --since '1 hour ago'` (U8). The app writes only startup lines and redacted errors. It never logs passwords, session ids, or invite or feed tokens, and the production server does not log requests. (The local dev server, `npm run dev`, does print request paths, including token paths. Use it only on your own machine.)
- **Replace the plan:** `npm run seed -- --reset` on the server, with `--env-file` as above. This deletes the plan's change log and snapshots; accounts stay.
- **Change settings:** edit `~/gantt-data/app.env`, then restart the service.

## Privacy checklist (GDPR)

- Data stays on Uberspace (Germany). The app makes no third-party requests: fonts and scripts are self-hosted, and a strict CSP is set.
- Web access logs are off by default on Uberspace. Leave them off, or note them in the privacy notice if you turn them on.
- After the conference: **Admin → Plan settings → Purge**, after downloading the JSON backup (the purge keeps no copy).
