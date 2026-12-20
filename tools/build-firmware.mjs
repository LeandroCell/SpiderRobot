import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = ['bash', 'tools/build-firmware.sh'];
const [command, ...args] = process.platform === 'win32' ? ['wsl.exe', '--', ...script] : script;
const result = spawnSync(command, args, {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
