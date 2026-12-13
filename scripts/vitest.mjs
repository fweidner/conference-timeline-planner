// Runs Vitest with normalised paths. On Windows, Git Bash reports the drive letter in
// lower case ("c:\…"), which makes Vitest load two copies of itself and fail with
// "failed to find the runner". Works the same from PowerShell.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** @param {string} p */
const upperDrive = (p) => (process.platform === 'win32' && /^[a-z]:/.test(p) ? p[0].toUpperCase() + p.slice(1) : p);
const cwd = upperDrive(process.cwd());
const bin = upperDrive(join(dirname(createRequire(import.meta.url).resolve('vitest/package.json')), 'vitest.mjs'));
const r = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
process.exit(r.status ?? 1);
