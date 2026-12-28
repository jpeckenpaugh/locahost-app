// Build a pre-provisioned unkernel data disk for the in-browser Lokarta demo:
// installs Node in the guest via the Alpine image's shim, copies the app
// bundle (browser/app) into /home/user/lokarta and seeds the cast.
// Run after refreshing browser/app from the built Docker image (see README).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    loadKernelModule,
    bundledBoot,
    createImageFromKwsparse,
    openDisk,
    createKernel,
    directBackend,
    nodeFs
} from 'unkernel/node';

const here = path.dirname(fileURLToPath(import.meta.url));
const distros = path.join(here, 'distros');
fs.mkdirSync(distros, { recursive: true });

const kernelPath = path.join(here, 'node_modules/unkernel/dist/unkernel.wasm');
const distroPath = path.join(distros, 'alpine.erofs');
const rawPath = path.join(distros, 'lokarta-data.img');

if (!fs.existsSync(distroPath)) {
    throw new Error('Missing distros/alpine.erofs. Run: npm run fetch-distro');
}

// 1. Raw (sparse) data disk image from the kernel's bundled template.
if (!fs.existsSync(rawPath)) {
    const mod = await loadKernelModule(kernelPath);
    const { datadisk } = bundledBoot(mod);
    if (!datadisk) throw new Error('The bundled kernel has no data disk template');
    fs.rmSync(rawPath, { force: true });
    const created = await createImageFromKwsparse(rawPath, datadisk);
    console.log(`data disk: ${created.size} bytes sparse at ${rawPath}`);
}

// 2. Boot the guest once, install Node and copy the app into /home/user/lokarta.
const vm = await createKernel({
    kernel: kernelPath,
    distro: distroPath,
    disks: [await openDisk(rawPath)],
    net: directBackend(),
    memoryMiB: 1536
});
const out = [];
vm.onOutput((bytes) => {
    const text = Buffer.from(bytes).toString();
    out.push(text);
    if (process.env.DEBUG) process.stderr.write(text);
});
const run = async (cmd, args = [], opts = {}) => {
    if (process.env.DEBUG) console.error('\n$', cmd, args.join(' '));
    const result = await vm.exec(cmd, args, opts);
    if (result.exitCode !== 0) {
        console.error(result.stdout, result.stderr);
        throw new Error(`guest command failed (${result.exitCode}): ${cmd} ${args.join(' ')}`);
    }
    return result.stdout;
};

try {
    await run('sh', ['-c', 'mkdir -p /home/user/lokarta']);
    const mount = await vm.mount('/mnt/lokarta-app', nodeFs(path.join(here, 'app')), { readOnly: true });
    console.log('copying app into guest...');
    await run('cp', ['-a', '/mnt/lokarta-app/.', '/home/user/lokarta/']);
    await mount.unmount();

    console.log('installing Node in the guest...');
    console.log(await run('sh', ['-c', 'node -v && npm -v']));

    console.log('seeding cast...');
    await run('sh', ['-c', 'cd /home/user/lokarta && node seed.js']);
    await run('sync');
    console.log('installed:', await run('sh', ['-c', 'du -sh /home/user/lokarta; ls /home/user/lokarta']));
    await run('poweroff');
    await vm.exited;
} catch (err) {
    console.error(err);
    try { await vm.stop?.(); } catch {}
    process.exitCode = 1;
}
