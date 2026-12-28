// In-browser Lokarta prototype: boot Alpine under unkernel, run the Node
// game server inside the guest, and show the guest client via the service
// worker preview relay (HTTP through vm.fetch, WebSockets through vm.connect).
import { createKernel, checkSupport, fetchOver } from '/vendor/unkernel/web.mjs';
import { websocketOver } from '/wsrelay.js';

const statusEl = document.getElementById('status');
const logEl = document.getElementById('log');
const placeholder = document.getElementById('placeholder');
const iframe = document.getElementById('game');
const openTab = document.getElementById('open-tab');

function log(message) {
    logEl.textContent += message + '\n';
    logEl.scrollTop = logEl.scrollHeight;
}
function status(message, error = false) {
    statusEl.textContent = message;
    statusEl.classList.toggle('error', error);
    log(message);
}
document.getElementById('show-log').onclick = () => {
    logEl.style.display = logEl.style.display === 'block' ? 'none' : 'block';
};

const vmId = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');
let vm = null;

// ---- HTTP relay (page side of /vm-sw.js's fetch protocol) -------------------
const SKIP = new Set(['host', 'connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'content-length', 'accept-encoding']);
const CREDITS = 4;
let activeFetches = 0;
const waitingFetches = [];

async function serveRelay(r, port) {
    const abort = new AbortController();
    let cancelled = false;
    let credits = CREDITS;
    let wake = null;
    port.onmessage = (e) => {
        if (e.data?.t === 'more') credits++;
        else if (e.data?.t === 'cancel') { cancelled = true; abort.abort(); }
        const w = wake; wake = null; w?.();
    };
    if (activeFetches >= 8) await new Promise(resolve => waitingFetches.push(resolve));
    activeFetches++;
    try {
        if (cancelled) return;
        if (!vm) { port.postMessage({ t: 'error', status: 503, message: 'The kernel is not running.' }); return; }
        const headers = new Headers();
        for (const [k, v] of r.headers) {
            if (SKIP.has(k.toLowerCase())) continue;
            try { headers.append(k, v); } catch {}
        }
        headers.set('accept-encoding', 'identity');
        const guest = `http://localhost:${r.port}`;
        if (headers.has('origin')) headers.set('origin', guest);
        let res;
        try {
            res = typeof vm.fetch === 'function'
                ? await vm.fetch(guest + r.path, { method: r.method, headers, body: r.body, redirect: 'manual', signal: abort.signal })
                : await fetchOver((p, o) => vm.connect(p, o), guest + r.path, { method: r.method, headers, body: r.body, redirect: 'manual', signal: abort.signal });
        } catch (e) {
            if (!cancelled) port.postMessage({ t: 'error', status: 502, message: `Nothing answered on the guest's port ${r.port} (${e?.message ?? e}).` });
            return;
        }
        port.postMessage({ t: 'head', status: res.status, statusText: res.statusText, headers: [...res.headers] });
        const reader = res.body?.getReader();
        if (reader) {
            for (;;) {
                while (credits <= 0 && !cancelled) await new Promise(w => { wake = w; });
                if (cancelled) { void reader.cancel().catch(() => {}); return; }
                const { done, value } = await reader.read();
                if (done) break;
                if (!value?.byteLength) continue;
                const copy = value.slice();
                credits--;
                port.postMessage({ t: 'chunk', data: copy.buffer }, [copy.buffer]);
            }
        }
        if (!cancelled) port.postMessage({ t: 'end' });
    } catch (e) {
        if (!cancelled) port.postMessage({ t: 'error', status: 502, message: `The guest's response failed: ${e?.message ?? e}` });
    } finally {
        activeFetches--;
        waitingFetches.shift()?.();
        port.close();
    }
}

// ---- WebSocket relay (page side of vm-ws.js's protocol) --------------------
const MAX_SOCKETS = 32;
const WS_CREDITS = 16;
const HANDSHAKE_MS = 30_000;
let chan = null;
const socks = new Map();
const post = (m) => { try { chan?.postMessage(m); } catch {} };
const wake = (s) => { const w = s.wake; s.wake = null; w?.(); };
function drop(s) {
    if (s.dropped) return;
    s.dropped = true;
    wake(s);
    if (s.ws) s.ws.close();
    else s.abort.abort();
}
function onDocWs(d) {
    if (!d || typeof d.id !== 'string') return;
    const s = socks.get(d.id);
    switch (d.t) {
        case 'ws-open': if (!s) void openWs(d); break;
        case 'ws-send':
            if (!s?.ws) break;
            if (typeof d.data === 'string') void s.ws.send(d.data).then(() => post({ t: 'ws-sent', id: d.id, n: new TextEncoder().encode(d.data).length }));
            else if (d.data instanceof ArrayBuffer) { const n = d.data.byteLength; void s.ws.send(new Uint8Array(d.data)).then(() => post({ t: 'ws-sent', id: d.id, n })); }
            break;
        case 'ws-ack': if (s) { s.credits++; wake(s); } break;
        case 'ws-close':
            if (!s) break;
            if (s.ws && d.code !== undefined && !s.dropped) {
                try { s.ws.close(d.code, d.reason ?? ''); } catch { s.ws.close(); }
            } else if (s.ws && !s.dropped) s.ws.close();
            else drop(s);
            break;
    }
}
async function openWs(d) {
    const { id } = d;
    const fail = (message) => post({ t: 'ws-error', id, message });
    if (!Number.isInteger(d.port) || d.port < 1 || d.port > 65535 || typeof d.path !== 'string' || !d.path.startsWith('/')) return fail('a bad WebSocket request');
    if (!vm || typeof vm.connect !== 'function') return fail('the kernel is not running');
    if (socks.size >= MAX_SOCKETS) return fail(`too many WebSockets into the guest (at most ${MAX_SOCKETS} at once)`);
    const s = { abort: new AbortController(), ws: null, credits: WS_CREDITS, wake: null, dropped: false };
    socks.set(id, s);
    post({ t: 'ws-accept', id });
    navigator.locks?.request(`kw-ws-${id}`, () => drop(s)).catch(() => {});
    const guest = `http://localhost:${d.port}`;
    const webOrigin = `http://localhost:${d.port === 8081 ? 8000 : d.port}`;
    let ws;
    try {
        ws = await websocketOver((port, o) => vm.connect(port, o), `ws://localhost:${d.port}${d.path}`, {
            protocols: Array.isArray(d.protocols) ? d.protocols.map(String) : [],
            headers: { origin: webOrigin },
            signal: AbortSignal.any([s.abort.signal, AbortSignal.timeout(HANDSHAKE_MS)])
        });
    } catch (e) {
        socks.delete(id);
        if (!s.dropped) fail(`${e?.message ?? e} (guest port ${d.port})`);
        return;
    }
    if (s.dropped) { ws.close(); socks.delete(id); return; }
    s.ws = ws;
    post({ t: 'ws-opened', id, protocol: ws.protocol });
    const reader = ws.messages.getReader();
    try {
        for (;;) {
            while (s.credits <= 0 && !s.dropped) await new Promise(r => { s.wake = r; });
            if (s.dropped) break;
            const { done, value } = await reader.read();
            if (done) break;
            s.credits--;
            const data = typeof value === 'string' ? value : value.slice().buffer;
            post({ t: 'ws-msg', id, data });
        }
    } catch {}
    const closed = await ws.closed;
    if (socks.get(id) === s) socks.delete(id);
    if (!s.dropped) post({ t: 'ws-closed', id, ...closed });
}

// ---- boot -------------------------------------------------------------------
async function registerRelay() {
    const reg = await navigator.serviceWorker.register('/vm-sw.js', { scope: '/vm/', updateViaCache: 'none' });
    if (!reg.active) {
        const worker = reg.installing ?? reg.waiting;
        await new Promise((resolve, reject) => {
            const check = () => {
                if (worker.state === 'activated') resolve();
                else if (worker.state === 'redundant') reject(new Error('service worker failed to install'));
            };
            worker.addEventListener('statechange', check);
            check();
        });
    }
    navigator.serviceWorker.addEventListener('message', (e) => {
        const d = e.data;
        const port = e.ports[0];
        if (!port || d?.t !== 'kw-vm-fetch' || d.vmId !== vmId) return;
        port.postMessage({ t: 'accept' });
        void serveRelay(d, port);
    });
    navigator.serviceWorker.startMessages();
}

async function main() {
    const support = await checkSupport();
    if (!support.ok) {
        status('Browser unsupported: ' + support.problems.join('; '), true);
        return;
    }
    await registerRelay();
    chan = new BroadcastChannel(`kw-vm-${vmId}`);
    chan.onmessage = (e) => onDocWs(e.data);
    navigator.locks?.request(`kw-vm-${vmId}`, () => new Promise(() => {})).catch(() => {});

    status('booting Linux kernel…');
    const progressStages = new Map();
    const { version: diskVersion } = await fetch('/distros/manifest.json', { cache: 'no-store' }).then(r => r.json());
    const dataImage = new URL('/distros/lokarta-data.img?v=' + encodeURIComponent(diskVersion), location.href).href;
    vm = await createKernel({
        worker: false,
        distro: '/distros/alpine.erofs',
        disks: [{ kind: 'http', url: dataImage, persist: 'lokarta-saves-v1' }],
        memoryMiB: 1536,
        onProgress: (p) => {
            if (progressStages.get(p.stage) !== p.loaded) {
                progressStages.set(p.stage, p.loaded);
                if (p.stage === 'kernel') status(`loading kernel${p.loaded ? '…' : '…'}`);
            }
        }
    });
    window.__lokarta = { vm, vmId };
    log('kernel booted');
    status('starting Lokarta server in the guest…');
    const started = await vm.exec('sh', ['-c', 'cd /home/user/lokarta && nohup node engine/serve.js --config local.js > /tmp/lokarta.log 2>&1 & echo $!']);
    log('server pid ' + started.stdout.trim() + ' ' + started.stderr.trim());

    let ready = false;
    for (let i = 0; i < 240; i++) {
        const up = await vm.exec('sh', ['-c', 'grep -q "escuchando en el puerto" /tmp/lokarta.log && echo up']);
        if (up.stdout.trim() === 'up') { ready = true; break; }
        await new Promise(r => setTimeout(r, 500));
    }
    if (ready) {
        try {
            const res = await vm.fetch('http://localhost:8000/jetyum/motor.json');
            ready = res.ok;
        } catch { ready = false; }
    }
    if (!ready) {
        const logOut = await vm.exec('sh', ['-c', 'cat /tmp/lokarta.log 2>/dev/null | tail -30']);
        status('Lokarta server did not start', true);
        log(logOut.stdout);
        return;
    }
    status('ready');
    placeholder.hidden = true;
    iframe.hidden = false;
    const url = `/vm/${vmId}/8000/jetyum/?party=1`;
    iframe.src = url;
    openTab.href = url;
    openTab.classList.remove('disabled');
    log('preview: ' + url);
    setInterval(() => { vm?.sync?.().catch(() => {}); }, 10000);
}

main().catch(err => {
    console.error(err);
    status(String(err?.stack || err), true);
});
