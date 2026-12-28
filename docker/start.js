const { spawnSync, spawn } = require('node:child_process');
const path = require('node:path');

// One-time cast migration and seeding (idempotent) before the server starts.
const seed = spawnSync(process.execPath, [path.join(__dirname, 'seed.js')], { stdio: 'inherit' });
if (seed.status !== 0) process.exit(seed.status ?? 1);

const server = spawn(process.execPath, [path.join(__dirname, 'engine/serve.js'), '--config', 'local.js'], { stdio: 'inherit' });
for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => server.kill(signal));
}
server.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
});
