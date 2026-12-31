// In-browser Lokarta prototype: boot Alpine under unkernel, run the Node
// game server inside the guest, and show the guest client via the service
// worker preview relay (HTTP through vm.fetch, WebSockets through vm.connect).
import { createKernel, checkSupport, fetchOver } from '/vendor/unkernel/web.mjs';
import { websocketOver } from '/wsrelay.js';

const iframe = document.getElementById('game');
const loading = document.getElementById('loading');
const barFill = document.getElementById('bar-fill');
const detailEl = document.getElementById('detail');
const percentEl = document.getElementById('percent');
const errorBox = document.getElementById('error-box');
const errorDetail = document.getElementById('error-detail');
document.getElementById('retry').onclick = () => location.reload();

// ---- loading progress UI ----------------------------------------------------
const BOUNDS = { support: [0, 5], kernel: [5, 45], vm: [45, 65], server: [65, 96], client: [96, 100] };
const stepEls = Object.fromEntries([...document.querySelectorAll('#steps li')].map(li => [li.dataset.step, li]));
let target = 0;
let shown = 0;
let activeStep = null;
let bootLog = [];

function paintProgress() {
    barFill.style.width = shown.toFixed(1) + '%';
    percentEl.textContent = Math.floor(shown) + '%';
}
setInterval(() => {
    if (shown >= target) return;
    shown = Math.min(target, shown + Math.max(0.25, (target - shown) * 0.10));
    paintProgress();
}, 80);

function detail(text) {
    detailEl.textContent = text;
}
function setTarget(value) {
    target = Math.max(target, Math.min(100, value));
}
function startStep(id, text) {
    activeStep = id;
    for (const [key, el] of Object.entries(stepEls)) {
        if (key === id) { el.classList.remove('done', 'error'); el.classList.add('active'); }
        else if (['support', 'kernel', 'vm', 'server', 'client'].indexOf(key) < ['support', 'kernel', 'vm', 'server', 'client'].indexOf(id)) el.classList.add('done');
    }
    setTarget(BOUNDS[id][0]);
    if (text) detail(text);
}
function finishStep(id) {
    if (stepEls[id]) {
        stepEls[id].classList.remove('active', 'error');
        if (!stepEls[id].classList.contains('error')) stepEls[id].classList.add('done');
    }
    setTarget(BOUNDS[id][1]);
}
function failStep(id, message, details) {
    const el = stepEls[id || activeStep];
    if (el) { el.classList.remove('active', 'done'); el.classList.add('error'); }
    detail(message);
    errorDetail.textContent = details || message;
    errorBox.classList.add('visible');
    loading.classList.remove('done');
    loading.style.display = '';
}
function note(line) {
    bootLog.push(line);
    if (bootLog.length > 200) bootLog.shift();
}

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
    // Jetyum's local player mode verifies the browser Origin against its web port
    // (8000), while the game socket itself runs on 8081.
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
    await reg.update().catch(() => {});
    const installing = reg.installing ?? reg.waiting;
    if (installing) {
        await new Promise((resolve, reject) => {
            const check = () => {
                if (installing.state === 'activated') resolve();
                else if (installing.state === 'redundant') reject(new Error('service worker failed to install'));
            };
            installing.addEventListener('statechange', check);
            check();
        });
    } else if (!reg.active) {
        throw new Error('service worker did not activate');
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

let vm = null;
const vmId = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');

// ---- Tailscale exit node + OpenCode.ai Auth panel ---------------------------
// Tailscale node keys live only in localStorage (kw.tailscale), as the SDK
// recommends; OpenCode.ai OAuth tokens live in kw.opencode (this browser
// profile only) and are sent to the guest bridge per request. Nothing here is
// bundled into the static site or written to logs.
const TS_STORAGE_KEY = 'kw.tailscale';
const OPENCODE_STORAGE_KEY = 'kw.opencode';

const integrationToggle = document.getElementById('integration-toggle');
const integrationDot = document.getElementById('integration-dot');
const integrationPanel = document.getElementById('integration-panel');
const integrationSummary = document.getElementById('integration-summary');
const integrationClose = document.getElementById('integration-close');
const tsStatusEl = document.getElementById('ts-status');
const tsLoginWrap = document.getElementById('ts-login-wrap');
const tsLoginLink = document.getElementById('ts-login-link');
const tsExitSelect = document.getElementById('ts-exit-select');
const tsExitStatus = document.getElementById('ts-exit-status');
const opencodeStatusEl = document.getElementById('opencode-status');
const opencodeLoginBtn = document.getElementById('opencode-login');
const opencodeSignoutBtn = document.getElementById('opencode-signout');
const opencodeDeviceBox = document.getElementById('opencode-device');
const opencodeDeviceLink = document.getElementById('opencode-device-link');
const opencodeCodeEl = document.getElementById('opencode-code');
const opencodeDeviceStatus = document.getElementById('opencode-device-status');
const opencodeCancelBtn = document.getElementById('opencode-cancel');

const integration = {
    ready: false,
    tailscale: { status: null, authURL: '', error: '' },
    opencode: { credential: readOpenCodeCredential(), device: null, error: '', busy: false, pollToken: 0, lastCheckedAt: 0 },
    exitSelectKey: ''
};

function safeHttpUrl(value) {
    try {
        const url = new URL(String(value));
        return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
    } catch {
        return '';
    }
}

function readTailscaleSaved() {
    try {
        const parsed = JSON.parse(localStorage.getItem(TS_STORAGE_KEY) || '{}');
        if (!parsed || typeof parsed !== 'object') return { state: null, exitNode: '' };
        return {
            state: parsed.state && typeof parsed.state === 'object' ? parsed.state : null,
            exitNode: typeof parsed.exitNode === 'string' ? parsed.exitNode : ''
        };
    } catch {
        return { state: null, exitNode: '' };
    }
}

function writeTailscaleSaved(saved) {
    try {
        const out = {};
        if (saved && saved.state) out.state = saved.state;
        if (saved && saved.exitNode) out.exitNode = saved.exitNode;
        if (Object.keys(out).length) localStorage.setItem(TS_STORAGE_KEY, JSON.stringify(out));
        else localStorage.removeItem(TS_STORAGE_KEY);
    } catch {
        // Storage can be disabled; the node still runs for this tab.
    }
}

function readOpenCodeCredential() {
    try {
        const parsed = JSON.parse(localStorage.getItem(OPENCODE_STORAGE_KEY) || 'null');
        if (!parsed || typeof parsed !== 'object' || typeof parsed.access !== 'string' || !parsed.access) return null;
        return parsed;
    } catch {
        return null;
    }
}

function writeOpenCodeCredential(credential) {
    try {
        if (credential && typeof credential === 'object' && typeof credential.access === 'string' && credential.access) {
            localStorage.setItem(OPENCODE_STORAGE_KEY, JSON.stringify(credential));
        } else {
            localStorage.removeItem(OPENCODE_STORAGE_KEY);
        }
    } catch {
        // Best effort persistence.
    }
}

function exitNodeValue(node) {
    if (!node) return '';
    return String(node.name || node.hostname || node.address || node.id || '').trim();
}

function exitNodeLabel(node) {
    if (!node) return '';
    const name = node.name || node.hostname || node.address || `node ${node.id}`;
    const address = node.address && node.address !== name ? ` (${node.address})` : '';
    const offline = node.online === false ? ' — offline' : '';
    return name + address + offline;
}

async function guestRequest(path, body = {}) {
    if (!vm) throw new Error('The local VM is still starting.');
    const response = await vm.fetch('http://localhost:8000' + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
    });
    let text = '';
    let payload = null;
    try {
        text = await response.text();
        payload = text ? JSON.parse(text) : null;
    } catch {
        payload = null;
    }
    if (!response.ok) {
        const message = payload && (payload.error || payload.error_description)
            ? String(payload.error || payload.error_description)
            : `HTTP ${response.status}`;
        const error = new Error(message);
        error.status = response.status;
        error.payload = payload;
        throw error;
    }
    return payload || {};
}

function maybeAutoSelectExitNode() {
    const status = integration.tailscale.status;
    if (!status || status.state !== 'running') return;
    const saved = readTailscaleSaved();
    if (saved.exitNode) return;
    const nodes = Array.isArray(status.exitNodes) ? status.exitNodes : [];
    const online = nodes.filter((node) => node && node.online !== false);
    if (online.length !== 1) return;
    const choice = exitNodeValue(online[0]);
    if (!choice) return;
    saved.exitNode = choice;
    writeTailscaleSaved(saved);
    if (vm && vm.tailscale && typeof vm.tailscale.setExitNode === 'function') {
        vm.tailscale.setExitNode(choice);
        try { integration.tailscale.status = vm.tailscale.status(); } catch {}
    }
}

function handleTailscaleEvent(event) {
    if (!event || typeof event.type !== 'string') return;
    if (event.type === 'state') {
        const saved = readTailscaleSaved();
        saved.state = event.state;
        writeTailscaleSaved(saved);
        renderIntegration();
        return;
    }
    if (event.type === 'authurl') {
        const url = safeHttpUrl(event.url);
        if (url) {
            integration.tailscale.authURL = url;
            openIntegrationPanel();
        }
        renderIntegration();
        return;
    }
    if (event.type === 'status') {
        integration.tailscale.status = event.status || null;
        integration.tailscale.error = event.status && event.status.error ? String(event.status.error) : '';
        if (event.status && event.status.state === 'running') {
            integration.tailscale.authURL = '';
        } else if (event.status && event.status.authURL) {
            integration.tailscale.authURL = safeHttpUrl(event.status.authURL) || integration.tailscale.authURL;
        }
        maybeAutoSelectExitNode();
        renderIntegration();
    }
}

function setupComplete() {
    const status = integration.tailscale.status;
    return !!(
        status &&
        status.state === 'running' &&
        status.exitNode &&
        status.exitNode.usable &&
        integration.opencode.credential
    );
}

function tailscaleTone() {
    const status = integration.tailscale.status;
    if (!status) return 'attention';
    if (integration.tailscale.error || status.state === 'stopped' || status.state === 'logged-out') return 'error';
    if (status.state !== 'running') return 'attention';
    if (!status.exitNode || !status.exitNode.usable) return 'attention';
    return 'ok';
}

function renderIntegration() {
    if (!integrationToggle) return;
    const status = integration.tailscale.status;
    const tsTone = tailscaleTone();
    const credential = integration.opencode.credential;
    const opencodeTone = integration.opencode.error ? 'error' : (credential ? 'ok' : 'attention');
    const overall = tsTone === 'error' || opencodeTone === 'error'
        ? 'error'
        : (tsTone === 'ok' && opencodeTone === 'ok' ? 'ok' : 'attention');
    integrationDot.className = overall;
    const tsWord = !status ? 'starting' : {
        running: status.exitNode && status.exitNode.usable ? 'exit node ready' : 'connected',
        'needs-login': 'login needed',
        'needs-machine-auth': 'approval pending',
        connecting: 'connecting',
        starting: 'starting',
        idle: 'starting',
        stopped: 'stopped',
        'logged-out': 'logged out'
    }[status.state] || status.state;
    const openWord = credential ? 'signed in' : (integration.opencode.device ? 'waiting for login' : 'not signed in');
    integrationSummary.textContent = `Tailscale ${tsWord} · OpenCode.ai ${openWord}`;

    // Tailscale card
    let tsText = 'Starting Tailscale…';
    if (status) {
        if (status.state === 'running') {
            tsText = `Connected${status.name ? ` as ${status.name}` : ''}${status.addresses && status.addresses[0] ? ` (${status.addresses[0]})` : ''}.`;
        } else if (status.state === 'needs-login') {
            tsText = 'Login required to add this browser to your tailnet.';
        } else if (status.state === 'needs-machine-auth') {
            tsText = 'Logged in; waiting for a Tailscale admin to approve this device.';
        } else if (status.state === 'connecting' || status.state === 'starting' || status.state === 'idle') {
            tsText = `Connecting to Tailscale${status.error ? ` (${status.error})` : '…'}`;
        } else if (status.state === 'stopped' || status.state === 'logged-out') {
            tsText = `Tailscale ${status.state}${status.error ? `: ${status.error}` : '.'}`;
        } else {
            tsText = `Tailscale ${status.state}${status.error ? `: ${status.error}` : '.'}`;
        }
    } else if (integration.tailscale.error) {
        tsText = integration.tailscale.error;
    }
    tsStatusEl.textContent = tsText;
    tsStatusEl.classList.toggle('error', tsTone === 'error');
    const authUrl = safeHttpUrl(integration.tailscale.authURL);
    tsLoginWrap.hidden = !authUrl;
    if (authUrl) tsLoginLink.href = authUrl;

    const saved = readTailscaleSaved();
    const nodes = Array.isArray(status && status.exitNodes) ? status.exitNodes : [];
    const current = saved.exitNode || (status && status.exitNode && status.exitNode.selected) || '';
    const selectDisabled = !integration.ready || !status || status.state !== 'running' || (!nodes.length && !current);
    const key = JSON.stringify([
        nodes.map((node) => [exitNodeValue(node), exitNodeLabel(node)]),
        current,
        selectDisabled
    ]);
    if (key !== integration.exitSelectKey) {
        integration.exitSelectKey = key;
        tsExitSelect.textContent = '';
        const none = document.createElement('option');
        none.value = '';
        none.textContent = nodes.length ? 'Select an exit node…' : 'No exit nodes advertised';
        tsExitSelect.append(none);
        for (const node of nodes) {
            const option = document.createElement('option');
            option.value = exitNodeValue(node);
            option.textContent = exitNodeLabel(node);
            tsExitSelect.append(option);
        }
        if (current && !nodes.some((node) => exitNodeValue(node) === current)) {
            const option = document.createElement('option');
            option.value = current;
            option.textContent = `${current} — not currently listed`;
            tsExitSelect.append(option);
        }
        tsExitSelect.value = current;
        tsExitSelect.disabled = selectDisabled;
    } else {
        tsExitSelect.disabled = selectDisabled;
    }

    if (!status) {
        tsExitStatus.textContent = '';
    } else if (status.state !== 'running') {
        tsExitStatus.textContent = saved.exitNode
            ? `Saved exit node: ${saved.exitNode}. It applies when Tailscale connects.`
            : '';
    } else if (status.exitNode && status.exitNode.usable) {
        const chosen = status.exitNode.peer
            ? (status.exitNode.peer.name || status.exitNode.peer.address || status.exitNode.selected)
            : status.exitNode.selected;
        tsExitStatus.textContent = `Exit node ${chosen} is in use — guest internet and OpenCode.ai go through it.`;
    } else if (status.exitNode) {
        const reason = status.exitNode.reason ? ` (${status.exitNode.reason})` : '';
        tsExitStatus.textContent = `Exit node ${status.exitNode.selected} is not usable${reason}. Guest internet is blocked until it is available.`;
    } else if (!nodes.length) {
        tsExitStatus.textContent = 'No exit nodes are advertised by your tailnet. Approve an exit node in Tailscale, then choose it here.';
    } else {
        tsExitStatus.textContent = 'Choose an exit node so guest internet and OpenCode.ai leave through your tailnet.';
    }

    // OpenCode.ai card
    const device = integration.opencode.device;
    const tsNetworkReady = !!(status && status.state === 'running' && status.exitNode && status.exitNode.usable);
    let openText = tsNetworkReady
        ? 'Not signed in. Sign in with your OpenCode.ai account to use live companion models.'
        : 'Not signed in. Log in to Tailscale and choose a usable exit node first, then sign in with OpenCode.ai.';
    if (device) {
        openText = 'Waiting for OpenCode.ai authorization…';
    } else if (credential) {
        const metadata = credential.metadata && typeof credential.metadata === 'object' ? credential.metadata : {};
        const who = metadata.email || metadata.name || '';
        const org = metadata.orgName || metadata.orgID || '';
        openText = `Signed in${who ? ` as ${who}` : ''}${org ? ` · ${org}` : ''}.`;
        const expires = Number(credential.expires);
        if (Number.isFinite(expires) && expires > 0) {
            const date = new Date(expires);
            if (!Number.isNaN(date.getTime())) openText += ` Session expires ${date.toLocaleString()}.`;
        }
    }
    if (credential && !tsNetworkReady && !device) {
        openText += ' Live inference needs a usable Tailscale exit node.';
    }
    if (integration.opencode.error) openText = `${openText} ${integration.opencode.error}`;
    opencodeStatusEl.textContent = openText;
    opencodeStatusEl.classList.toggle('error', !!integration.opencode.error);

    opencodeLoginBtn.hidden = !!device || !!credential;
    opencodeLoginBtn.disabled = !integration.ready || integration.opencode.busy;
    opencodeLoginBtn.textContent = integration.opencode.busy ? 'Starting sign-in…' : 'Sign in with OpenCode.ai';
    opencodeSignoutBtn.hidden = !credential || !!device;
    opencodeDeviceBox.hidden = !device;
    if (device) {
        opencodeDeviceLink.href = device.url;
        opencodeCodeEl.textContent = device.user_code || '';
        opencodeDeviceStatus.textContent = integration.opencode.error || 'Waiting for authorization…';
        opencodeDeviceStatus.classList.toggle('error', !!integration.opencode.error);
    }
}

function openIntegrationPanel() {
    if (!integrationPanel) return;
    integrationPanel.hidden = false;
    integrationToggle.setAttribute('aria-expanded', 'true');
    renderIntegration();
    void refreshOpenCodeStatus();
}

function closeIntegrationPanel() {
    if (!integrationPanel) return;
    integrationPanel.hidden = true;
    integrationToggle.setAttribute('aria-expanded', 'false');
}

async function refreshOpenCodeStatus() {
    const credential = integration.opencode.credential;
    if (!credential || !integration.ready || integration.opencode.device || integration.opencode.busy) return;
    if (Date.now() - integration.opencode.lastCheckedAt < 15000) return;
    integration.opencode.lastCheckedAt = Date.now();
    try {
        const result = await guestRequest('/jetyum/companion/opencode/status', { credential });
        if (result.authenticated === true) {
            if (result.credential && typeof result.credential === 'object') {
                integration.opencode.credential = result.credential;
                writeOpenCodeCredential(result.credential);
            }
            integration.opencode.error = '';
        } else if (result.authenticated === false) {
            integration.opencode.credential = null;
            writeOpenCodeCredential(null);
            integration.opencode.error = result.error || 'OpenCode.ai session expired. Sign in again.';
        }
    } catch (error) {
        // Network/Tailscale not ready yet: keep the saved credential and let
        // the user retry; do not sign them out on a transient error.
    }
    renderIntegration();
}

function cancelOpenCodeDeviceLogin() {
    integration.opencode.pollToken++;
    integration.opencode.device = null;
    integration.opencode.busy = false;
    integration.opencode.error = '';
    renderIntegration();
}

async function startOpenCodeDeviceLogin() {
    if (!integration.ready || integration.opencode.busy) return;
    integration.opencode.error = '';
    integration.opencode.busy = true;
    renderIntegration();
    try {
        const started = await guestRequest('/jetyum/companion/opencode/device/start', {});
        const url = safeHttpUrl(started.verification_uri_complete || started.verification_uri);
        if (!url) throw new Error('OpenCode.ai returned no verification URL.');
        const token = integration.opencode.pollToken + 1;
        integration.opencode.pollToken = token;
        integration.opencode.device = {
            device_code: String(started.device_code || ''),
            user_code: String(started.user_code || ''),
            url,
            interval: Math.max(1, Number(started.interval) || 5) * 1000,
            expiresAt: Date.now() + Math.max(60, Number(started.expires_in) || 600) * 1000,
            server: started.server
        };
        integration.opencode.busy = false;
        integration.opencode.error = '';
        renderIntegration();
        try { window.open(url, '_blank', 'noopener,noreferrer'); } catch {}
        void pollOpenCodeDeviceLogin(token);
    } catch (error) {
        integration.opencode.busy = false;
        integration.opencode.error = error && error.message ? error.message : String(error);
        renderIntegration();
    }
}

async function pollOpenCodeDeviceLogin(token) {
    const device = integration.opencode.device;
    if (!device) return;
    let intervalMs = device.interval;
    while (integration.opencode.pollToken === token && integration.opencode.device === device) {
        if (Date.now() >= device.expiresAt) {
            integration.opencode.device = null;
            integration.opencode.error = 'OpenCode.ai login code expired. Start again.';
            renderIntegration();
            return;
        }
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
        if (integration.opencode.pollToken !== token || integration.opencode.device !== device) return;
        let result;
        try {
            result = await guestRequest('/jetyum/companion/opencode/device/poll', {
                device_code: device.device_code,
                server: device.server
            });
        } catch (error) {
            const payload = error && error.payload ? error.payload : null;
            if ((payload && payload.status === 'expired') || (error && error.status === 400)) {
                integration.opencode.device = null;
                integration.opencode.error = error.message || 'OpenCode.ai login failed.';
                renderIntegration();
                return;
            }
            integration.opencode.error = error && error.message ? error.message : String(error);
            renderIntegration();
            intervalMs = Math.min(intervalMs + 3000, 15000);
            continue;
        }
        if (result.status === 'complete' && result.credential && typeof result.credential === 'object') {
            integration.opencode.credential = result.credential;
            writeOpenCodeCredential(result.credential);
            integration.opencode.device = null;
            integration.opencode.error = '';
            integration.opencode.pollToken++;
            integration.opencode.lastCheckedAt = Date.now();
            renderIntegration();
            return;
        }
        if (result.status === 'pending') {
            integration.opencode.error = '';
            renderIntegration();
            continue;
        }
        if (result.status === 'slow_down') {
            intervalMs += 5000;
            continue;
        }
        integration.opencode.device = null;
        integration.opencode.error = result.error_description || result.error || 'OpenCode.ai login failed.';
        renderIntegration();
        return;
    }
}

if (integrationToggle) {
    integrationToggle.addEventListener('click', () => {
        if (integrationPanel.hidden) openIntegrationPanel();
        else closeIntegrationPanel();
    });
    integrationClose.addEventListener('click', closeIntegrationPanel);
    tsExitSelect.addEventListener('change', () => {
        const choice = tsExitSelect.value.trim();
        const saved = readTailscaleSaved();
        saved.exitNode = choice;
        writeTailscaleSaved(saved);
        if (vm && vm.tailscale && typeof vm.tailscale.setExitNode === 'function') {
            vm.tailscale.setExitNode(choice || null);
            try { integration.tailscale.status = vm.tailscale.status(); } catch {}
        }
        integration.exitSelectKey = '';
        renderIntegration();
    });
    opencodeLoginBtn.addEventListener('click', () => { void startOpenCodeDeviceLogin(); });
    opencodeCancelBtn.addEventListener('click', cancelOpenCodeDeviceLogin);
    opencodeSignoutBtn.addEventListener('click', () => {
        cancelOpenCodeDeviceLogin();
        integration.opencode.credential = null;
        writeOpenCodeCredential(null);
        integration.opencode.lastCheckedAt = 0;
        renderIntegration();
    });
    renderIntegration();
}

async function main() {
    startStep('support', 'Checking WebAssembly and JSPI support…');
    const support = await checkSupport();
    if (!support.ok) {
        failStep('support', 'This browser cannot run the in-browser VM.', support.problems.join('\n'));
        return;
    }
    await registerRelay();
    chan = new BroadcastChannel(`kw-vm-${vmId}`);
    chan.onmessage = (e) => onDocWs(e.data);
    navigator.locks?.request(`kw-vm-${vmId}`, () => new Promise(() => {})).catch(() => {});
    finishStep('support');

    startStep('kernel', 'Loading Linux kernel and Lokarta image…');
    const { distro: distroName } = await fetch('/distros/manifest.json', { cache: 'no-store' }).then(r => r.json());
    const distroUrl = new URL('/distros/' + distroName, location.href).href;
    // Run the SMP kernel in Web Workers on shared memory (the page is
    // cross-origin isolated, so SharedArrayBuffer is available). Defaults to
    // 4 guest CPUs on desktops; ?cpus=N and ?worker=0 override for testing.
    const params = new URLSearchParams(location.search);
    const requestedCpus = Number.parseInt(params.get('cpus') ?? '', 10);
    const cpus = Number.isInteger(requestedCpus) && requestedCpus > 0 ? Math.min(16, requestedCpus) : 4;
    const worker = params.get('worker') !== '0';
    console.info(`[lokarta] VM: ${cpus} CPU${cpus === 1 ? '' : 's'}, worker=${worker}, crossOriginIsolated=${crossOriginIsolated}`);
    note(`vm config: cpus=${cpus} worker=${worker} coi=${crossOriginIsolated}`);
    const tailscaleSaved = readTailscaleSaved();
    const tailscaleSpec = {
        hostname: 'lokarta-browser',
        // Let NetStack rewrite the guest's 10.0.2.15 source to the node's
        // 100.x address. The SDK's guestAddress setup runs an exec() from
        // attachTailscale() before the worker's guest boot/tty service is up,
        // which races and times out when a saved Tailscale login is already
        // authorized at reload time.
        guestAddress: false,
        ...(tailscaleSaved.state ? { state: tailscaleSaved.state } : {}),
        ...(tailscaleSaved.exitNode ? { exitNode: tailscaleSaved.exitNode } : {})
    };
    const wispServers = params.get('wisp') || 'wss://wisp.unkernel.dev:6680/';
    const netSpec = {
        kind: 'net',
        // Guest internet uses the Tailscale exit node when one is selected;
        // the Wisp backend is only a fallback path for non-exit traffic.
        backend: { kind: 'wisp', servers: wispServers.split(',').map((s) => s.trim()).filter(Boolean) },
        tailscale: tailscaleSpec
    };
    note(`net config: tailscale=on exitNode=${tailscaleSaved.exitNode || 'none'} wisp=${wispServers}`);
    vm = await createKernel({
        worker,
        cpus,
        distro: distroUrl,
        disks: [{ kind: 'data', template: 'bundled', name: 'lokarta-data', version: 'v1' }],
        memoryMiB: 1536,
        net: netSpec,
        onTailscale: handleTailscaleEvent,
        onProgress: (p) => {
            if (p.stage === 'download') {
                const mb = (p.loaded / 1048576).toFixed(1);
                const total = p.total ? ' / ' + (p.total / 1048576).toFixed(1) + ' MB' : ' MB';
                detail(`Downloading Linux kernel — ${mb}${total}`);
                setTarget(p.total ? 5 + 30 * (p.loaded / p.total) : 20);
            } else if (p.stage === 'compile') {
                detail('Compiling Linux kernel to WebAssembly…');
                setTarget(38);
            } else if (p.stage === 'compiled') {
                detail(`Kernel compiled in ${Math.max(1, Math.round(p.ms || 0))} ms`);
                setTarget(42);
            } else if (p.stage === 'memory' || p.stage === 'instantiate') {
                detail('Allocating guest memory…');
                setTarget(45);
            } else if (p.stage === 'start') {
                detail('Booting Linux…');
                setTarget(50);
            }
        }
    });
    window.__lokarta = { vm, vmId };
    if (vm.tailscale) {
        const savedExit = readTailscaleSaved().exitNode;
        if (savedExit) vm.tailscale.setExitNode(savedExit);
        try { integration.tailscale.status = vm.tailscale.status(); } catch {}
        integration.tailscale.error = integration.tailscale.status && integration.tailscale.status.error
            ? String(integration.tailscale.status.error)
            : '';
        renderIntegration();
    }
    finishStep('kernel');

    startStep('vm', 'Guest Linux is starting…');
    // start.js runs the idempotent seed.js (Dev, Devi, Soro, etc.) before
    // launching the server; the distro no longer bakes a saves/jetyum.db.
    const started = await vm.exec('sh', ['-c', 'cd /home/user/lokarta && nohup node start.js > /tmp/lokarta.log 2>&1 & echo $!']);
    note('server pid ' + started.stdout.trim());
    finishStep('vm');

    startStep('server', 'Starting Node and loading the world…');
    const milestones = [
        ['items.xml:', 72, 'Loading item definitions…'],
        ['contenido:', 77, 'Loading scripts and content…'],
        ['mapa: continente', 82, 'Building the world map…'],
        ['spawns:', 87, 'Placing monsters and NPCs…'],
        ['registrado:', 91, 'Registering actions and commands…'],
        ['mundo en marcha', 94, 'World is running…']
    ];
    const reached = new Set();
    let ready = false;
    // Up to 4 minutes: on slow phones and under emulated AArch64 the world load
    // (items, map, content) can easily take 60-120 s.
    for (let i = 0; i < 600; i++) {
        const out = await vm.exec('sh', ['-c', 'cat /tmp/lokarta.log 2>/dev/null']);
        const text = out.stdout || '';
        for (const [needle, pct, message] of milestones) {
            if (!reached.has(needle) && text.includes(needle)) {
                reached.add(needle);
                detail(message);
                setTarget(pct);
            }
        }
        if (text.includes('escuchando en el puerto')) {
            setTarget(96);
            detail('Server is listening…');
            ready = true;
            break;
        }
        await new Promise(r => setTimeout(r, 400));
    }
    if (!ready) {
        const logOut = await vm.exec('sh', ['-c', 'cat /tmp/lokarta.log 2>/dev/null | tail -40']);
        note(logOut.stdout);
        failStep('server', 'The Lokarta server did not start.', logOut.stdout || bootLog.join('\n'));
        return;
    }
    // Confirm the guest HTTP server answers before revealing the client.
    try {
        const res = await vm.fetch('http://localhost:8000/jetyum/motor.json');
        if (!res.ok) throw new Error('HTTP ' + res.status);
    } catch (e) {
        failStep('server', 'The Lokarta server is not answering.', String(e?.stack || e));
        return;
    }
    integration.ready = true;
    renderIntegration();
    finishStep('server');

    startStep('client', 'Loading the game client…');
    iframe.hidden = false;
    const url = `/vm/${vmId}/8000/jetyum/?party=1`;
    const loaded = new Promise(resolve => {
        iframe.addEventListener('load', resolve, { once: true });
        setTimeout(resolve, 6000);
    });
    iframe.src = url;
    await loaded;
    finishStep('client');
    detail('Ready');
    target = 100;
    shown = 100;
    paintProgress();
    await new Promise(r => setTimeout(r, 350));
    loading.classList.add('done');
    setTimeout(() => { loading.style.display = 'none'; }, 450);
    // Surface the Tailscale/OpenCode.ai workflow on first load until it is set up.
    if (!setupComplete()) openIntegrationPanel();
    setInterval(() => { vm?.sync?.().catch(() => {}); }, 10000);
}

main().catch(err => {
    console.error(err);
    note(String(err?.stack || err));
    failStep(activeStep, 'Unexpected error while starting.', String(err?.stack || err));
});
