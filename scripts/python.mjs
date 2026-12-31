// Runs a Python script with the project's virtual environment, on macOS,
// Linux or Windows:  node scripts/python.mjs data-pipeline/update.py --refresh
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const windows = process.platform === 'win32';
const python = join(root, '.venv', ...(windows ? ['Scripts', 'python.exe'] : ['bin', 'python']));

if (!existsSync(python)) {
  const [create, pip] = windows
    ? ['py -m venv .venv', '.venv\\Scripts\\python -m pip']
    : ['python3 -m venv .venv', '.venv/bin/python -m pip'];
  console.error('Python environment missing. From the project folder, run:');
  console.error(`  ${create}`);
  console.error(`  ${pip} install -r data-pipeline/requirements.txt`);
  process.exit(1);
}

const { status, error } = spawnSync(python, process.argv.slice(2), {
  cwd: root,
  stdio: 'inherit',
  // Windows otherwise reads and prints text in a legacy encoding, which
  // garbles or rejects the curly quotes and arrows in our files.
  env: { ...process.env, PYTHONUTF8: '1' },
});
if (error) console.error(error.message);
process.exit(status ?? 1);
