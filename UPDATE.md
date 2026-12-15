# Updating the live app (Uberspace 7)

Push your changes to `main`, SSH into Uberspace, then paste this:

```bash
cd ~/apps/gantt &&
node --env-file=$HOME/apps/gantt-data/app.env --experimental-strip-types --no-warnings scripts/backup.ts &&
git pull --ff-only &&
npm ci --ignore-scripts &&
mkdir -p node_modules/better-sqlite3/build/Release &&
cp ~/apps/better_sqlite3.node node_modules/better-sqlite3/build/Release/ &&
BASE_PATH=gantt npm run build &&
node --env-file=$HOME/apps/gantt-data/app.env --experimental-strip-types --no-warnings scripts/migrate.ts &&
supervisorctl restart gantt
```

It backs up the database, gets the new code, builds it, runs new migrations and restarts the app. It stops at the first error. It updates the live folder directly, so run it at a quiet time: a failure partway can leave the app broken until it is fixed.

**Do not use `npm run deploy` for this server.** It would overwrite files in the git clone and remove the compiled `better_sqlite3.node`.

## Check

```bash
supervisorctl status gantt         # RUNNING (STARTING for the first 30 seconds)
supervisorctl tail gantt stderr    # errors, if any
```

Then sign in and open the plan.

## When the better-sqlite3 version changes

better-sqlite3's prebuilt binary needs glibc 2.29, which Uberspace 7 does not have (`GLIBC_2.29 not found`). So the app uses a copy compiled on the server, kept in `~/apps/better_sqlite3.node`. `npm ci` deletes the copy in `node_modules`, which is why the update puts it back.

Compile it again when the version of better-sqlite3 in `package-lock.json` changes, or if the file is missing. Run this after `npm ci`, then continue the update from `BASE_PATH=gantt npm run build`:

```bash
cd ~/apps/gantt/node_modules/better-sqlite3 &&
sed -i 's/-std=c++20/-std=c++2a/' binding.gyp &&
npx --yes node-gyp@13 rebuild --release --force_build=1 --python="$(command -v python3.12)" &&
cd ~/apps/gantt &&
node -e "const D=require('better-sqlite3'); console.log(new D(':memory:').prepare('select sqlite_version() v').get())" &&
cp node_modules/better-sqlite3/build/Release/better_sqlite3.node ~/apps/better_sqlite3.node
```

It must print a SQLite version.

## If an update goes wrong

- **Code:** `git switch --detach <previous commit>`, then run the update block from `npm ci` on. Go back with `git switch main` before the next update.
- **Database:** restore the backup as described in [docs/DEPLOY.md](docs/DEPLOY.md#backups), with `~/apps/gantt-data` instead of `~/gantt-data`. Edits made since the backup are lost. There is one backup file per day, so a second update on the same day replaces the first one's backup.

Backups contain account data. Keep them in `~/apps/gantt-data`, outside the web root.
