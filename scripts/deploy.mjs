// Deploys to Uberspace (U7 or U8). Runs from PowerShell or Git Bash: npm run deploy -- [options]
//
//   npm run deploy -- --setup     first time: Node 22, app.env, service, web backend, nightly backup cron
//   npm run deploy                build, upload, npm ci --omit=dev, migrate, restart
//   npm run deploy -- --seed      also load the seed plan (only into an empty database)
//   npm run deploy -- --dry-run   print what would run, change nothing
//
// Settings come from deploy.config.json (git-ignored; see deploy.config.example.json).
// Commands follow the Uberspace manuals (checked 13 Dec 2026): see docs/DEPLOY.md.
import { execSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const args = new Set(process.argv.slice(2));
const DRY = args.has('--dry-run');
const cfgFile = 'deploy.config.json';
if (!existsSync(cfgFile)) {
	console.error(`Missing ${cfgFile}. Copy deploy.config.example.json and fill it in.`);
	process.exit(1);
}
const cfg = {
	appDir: 'apps/gantt',
	dataDir: 'gantt-data',
	service: 'gantt',
	port: 4100,
	uberspace: 8,
	basePath: '',
	...JSON.parse(readFileSync(cfgFile, 'utf8'))
};
if (!/^[\w.-]+@[\w.-]+$/.test(cfg.host ?? '')) {
	console.error(`${cfgFile}: "host" must look like user@host.uberspace.de`);
	process.exit(1);
}
for (const k of ['host', 'origin']) {
	if (!cfg[k]) {
		console.error(`${cfgFile}: "${k}" is required.`);
		process.exit(1);
	}
}
if (![7, 8].includes(Number(cfg.uberspace))) {
	console.error(`${cfgFile}: "uberspace" must be 7 or 8.`);
	process.exit(1);
}
/** A path below the home directory, such as apps/gantt: no leading slash, no "~", no "." or ".." parts. */
/** @param {unknown} p */
const isHomePath = (p) => typeof p === 'string' && p.split('/').every((part) => /^[\w.-]+$/.test(part) && !/^\.+$/.test(part));
if (!/^[a-z0-9-]+$/i.test(cfg.service) || !isHomePath(cfg.appDir) || !isHomePath(cfg.dataDir)) {
	console.error(`${cfgFile}: service must be a simple name; appDir and dataDir must be paths relative to the home directory, such as apps/gantt.`);
	process.exit(1);
}
/** '' at the domain root, or '/gantt'. The build needs it too (vite.config.ts). */
const BASE = String(cfg.basePath).replace(/^\/+|\/+$/g, '').replace(/^(?=.)/, '/');
if (!/^(\/[\w-]+)*$/.test(BASE)) {
	console.error(`${cfgFile}: "basePath" must look like /gantt, or be empty for the domain root.`);
	process.exit(1);
}
if (!/^https:\/\/[^/]+$/.test(cfg.origin)) {
	console.error(`${cfgFile}: "origin" must be only https:// and the domain, without a path or a final slash. Put the path in "basePath".`);
	process.exit(1);
}
process.env.BASE_PATH = BASE.slice(1); // no leading slash: Git Bash would turn it into a Windows path
const URL_PATH = BASE || '/';
const U8 = Number(cfg.uberspace) === 8;
const APP = `$HOME/${cfg.appDir}`;
const DATA = `$HOME/${cfg.dataDir}`;
const ENVFILE = `${DATA}/app.env`;
const NODE = `node --env-file=${ENVFILE}`;
const TS = `${NODE} --experimental-strip-types --no-warnings`;

/** The files the server needs: the build, the scripts (which import src/lib), migrations and the seed. */
const SHIP = ['build', 'package.json', 'package-lock.json', 'migrations', 'scripts', 'src/lib', 'seed'];

/** @param {string} s */
const step = (s) => console.log(`\n▸ ${s}`);
/** @param {string} cmd @param {string[]} a */
function local(cmd, a) {
	console.log(`  $ ${cmd} ${a.join(' ')}`);
	if (DRY) return;
	// one command string (arguments here are fixed or come from deploy.config.json, which is validated above)
	execSync([cmd, ...a.map((/** @type {string} */ x) => (/^[\w./:@=-]+$/.test(x) ? x : JSON.stringify(x)))].join(' '), { stdio: 'inherit' });
}
/** Runs a bash script on the server in a login shell (so Uberspace's PATH and Node version apply). */
/** @param {string} script */
function remote(script) {
	console.log(script.replace(/^/gm, '  │ '));
	if (DRY) return;
	const r = spawnSync('ssh', [cfg.host, 'bash', '-l', '-s'], { input: `set -euo pipefail\n${script}\n`, stdio: ['pipe', 'inherit', 'inherit'] });
	if (r.status !== 0) {
		console.error(`Remote step failed (exit ${r.status}).`);
		process.exit(r.status ?? 1);
	}
}
const hasRsync = () => spawnSync('rsync', ['--version'], { stdio: 'ignore' }).status === 0;

async function upload() {
	step(`Upload to ${cfg.host}:${cfg.appDir}`);
	if (hasRsync()) {
		remote(`mkdir -p ${APP}`); // rsync does not create parent folders
		// --relative keeps paths; --delete only inside the shipped folders
		local('rsync', ['-az', '--relative', '--delete', ...SHIP.map((p) => `./${p}`), `${cfg.host}:${cfg.appDir}/`]);
		return;
	}
	// Windows often has no rsync: tar over ssh (bsdtar ships with Windows 10+ and Git Bash)
	const unpack = `mkdir -p ${APP} && cd ${APP} && rm -rf ${SHIP.filter((p) => !p.includes('.')).join(' ')} && tar -xzf -`;
	console.log(`  $ tar -czf - ${SHIP.join(' ')} | ssh ${cfg.host} '${unpack}'`);
	if (DRY) return;
	await new Promise((/** @type {(v?: unknown) => void} */ resolve, reject) => {
		const tar = spawn('tar', ['-czf', '-', ...SHIP], { stdio: ['ignore', 'pipe', 'inherit'] });
		const ssh = spawn('ssh', [cfg.host, unpack], { stdio: ['pipe', 'inherit', 'inherit'] });
		tar.stdout.pipe(ssh.stdin);
		ssh.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`upload failed (${code})`))));
		tar.on('error', reject);
	});
}

function setup() {
	step(`First-time setup (Uberspace ${cfg.uberspace})`);
	const nodeVersion = U8 ? 'uberspace tool nodejs version set 22' : 'uberspace tools version use node 22';
	const backend = U8 ? `uberspace web backend add ${URL_PATH} port ${cfg.port} --force` : `uberspace web backend set ${URL_PATH} --http --port ${cfg.port}`;
	const service = U8
		? `uberspace service add ${cfg.service} "node --env-file=${ENVFILE} build/index.js" --workdir ${APP} --directive Restart=always --directive RestartSec=5 || systemctl --user restart ${cfg.service}.service`
		: `cat > $HOME/etc/services.d/${cfg.service}.ini <<INI
[program:${cfg.service}]
directory=${APP}
command=node --env-file=${ENVFILE} build/index.js
autostart=true
autorestart=true
startsecs=30
INI
supervisorctl reread
supervisorctl update`;
	remote(`${nodeVersion}
mkdir -p ${DATA}/backups ${APP}
chmod 700 ${DATA}
if [ ! -f ${ENVFILE} ]; then
  cat > ${ENVFILE} <<ENV
DATABASE_PATH=${DATA}/gantt.sqlite
PORT=${cfg.port}
HOST=0.0.0.0
ORIGIN=${cfg.origin}
NODE_ENV=production
BODY_SIZE_LIMIT=6M
# Set only if Admin → Access & privacy shows that the proxy forwards the client address:
# ADDRESS_HEADER=X-Forwarded-For
# XFF_DEPTH=1
ENV
  chmod 600 ${ENVFILE}
  echo "Created ${ENVFILE}"
else
  echo "Keeping existing ${ENVFILE}"
fi`);
	deployRemote(); // install and migrate before the service first starts
	step('Service, web backend, nightly backup');
	remote(`${service}
${backend}
uberspace web backend list
NODE_BIN=$(command -v node)
LINE="15 3 * * * cd ${APP} && $NODE_BIN --env-file=${ENVFILE} --experimental-strip-types --no-warnings scripts/backup.ts >> $HOME/logs/${cfg.service}-backup.log 2>&1 # ${cfg.service}-backup"
( crontab -l 2>/dev/null | grep -v '# ${cfg.service}-backup' ; echo "$LINE" ) | crontab -
crontab -l | grep '${cfg.service}-backup'`);
}

function deployRemote() {
	step('Install production dependencies and migrate');
	remote(`cd ${APP}
node --version
npm ci --omit=dev --ignore-scripts --no-audit --no-fund  # better-sqlite3 loads its bundled prebuild; no compiler needed
${TS} scripts/migrate.ts${args.has('--seed') ? `\n${TS} scripts/seed.ts || true` : ''}`);
}

function restart() {
	step('Restart');
	remote(
		U8
			? `systemctl --user restart ${cfg.service}.service\nsleep 2\nsystemctl --user --no-pager status ${cfg.service}.service | head -5`
			: `supervisorctl restart ${cfg.service}\nsleep 2\nsupervisorctl status ${cfg.service}`
	);
	step('Check');
	console.log(`  GET ${cfg.origin}${BASE}/login`);
	if (!DRY) {
		const res = await_fetch(`${cfg.origin}${BASE}/login`);
		console.log(`  → ${res}`);
	}
}
/** @param {string} url */
function await_fetch(url) {
	const r = spawnSync(process.execPath, ['-e', `fetch(${JSON.stringify(url)}).then(r=>console.log(r.status),e=>console.log('error: '+e.message))`], { encoding: 'utf8' });
	return r.stdout.trim();
}

step('Build');
console.log(`  BASE_PATH=${process.env.BASE_PATH}`);
local('npm', ['run', 'build']);
await upload();
if (args.has('--setup')) setup();
else deployRemote();
restart();
console.log(`\nDone. ${args.has('--setup') ? `Create the first admin with:\n  ssh -t ${cfg.host} 'cd ${cfg.appDir} && ${TS} scripts/create-admin.ts'` : ''}`);
