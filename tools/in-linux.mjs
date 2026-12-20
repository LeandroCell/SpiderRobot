// Führt ein Bash-Skript aus, unter Windows in WSL: node tools/in-linux.mjs tools/build-firmware.sh
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = ['bash', process.argv[2]];
const [command, ...args] = process.platform === 'win32' ? ['wsl.exe', '--', ...script] : script;
const result = spawnSync(command, args, {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
