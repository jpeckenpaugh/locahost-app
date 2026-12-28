// Local server for the in-browser Lokarta prototype.
// Serves the static page, the unkernel SDK, the sparse data disk with Range
// support, and sets the COOP/COEP headers cross-origin isolation expects.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 8090);

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.wasm': 'application/wasm',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.svg': 'image/svg+xml',
    '.map': 'application/json'
};

const roots = [
    ['/vendor/unkernel/', path.join(here, 'node_modules/unkernel/dist')],
    ['/distros/', path.join(here, 'distros')],
    ['/', path.join(here, 'public')]
];

function resolveTarget(urlPath) {
    for (const [prefix, dir] of roots) {
        if (urlPath.startsWith(prefix)) {
            const rel = decodeURIComponent(urlPath.slice(prefix.length));
            const file = path.resolve(dir, rel);
            if (!file.startsWith(path.resolve(dir) + path.sep)) return null;
            return file;
        }
    }
    return null;
}

function setSecurityHeaders(res) {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
}

function sendRange(req, res, file, stat) {
    const etag = `"${path.basename(file)}-${stat.size}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Accept-Ranges', 'bytes');
    const range = req.headers.range;
    const ifRange = req.headers['if-range'];
    if (range && (!ifRange || ifRange === etag)) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
        if (!m) {
            res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
            res.end();
            return;
        }
        let start = m[1] === '' ? null : Number(m[1]);
        let end = m[2] === '' ? null : Number(m[2]);
        if (start === null && end !== null) {
            start = Math.max(0, stat.size - end);
            end = stat.size - 1;
        } else if (start !== null && end === null) {
            end = stat.size - 1;
        }
        if (start === null || start > end || start >= stat.size) {
            res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
            res.end();
            return;
        }
        end = Math.min(end, stat.size - 1);
        res.writeHead(206, {
            'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
            'Content-Length': end - start + 1,
            'Content-Range': `bytes ${start}-${end}/${stat.size}`
        });
        if (req.method === 'HEAD') return res.end();
        fs.createReadStream(file, { start, end }).pipe(res);
        return;
    }
    res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Content-Length': stat.size
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
}

const server = http.createServer((req, res) => {
    let pathname;
    try {
        pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
        res.writeHead(400); res.end(); return;
    }
    setSecurityHeaders(res);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405); res.end(); return;
    }
    if (pathname === '/vm-sw.js') {
        res.setHeader('Service-Worker-Allowed', '/');
    }
    if (pathname === '/distros/manifest.json') {
        fs.stat(path.join(here, 'distros/lokarta-data.img'), (err, stat) => {
            if (err) { res.writeHead(404); res.end('not found'); return; }
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ version: `${Math.round(stat.mtimeMs)}-${stat.size}` }));
        });
        return;
    }
    if (pathname.startsWith('/vm/')) {
        res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('<!doctype html><meta charset="utf-8"><title>Lokarta preview</title>' +
            '<p>This preview URL is answered by the open Lokarta page through its service worker. ' +
            'Open <a href="/">/</a> first and reload normally.</p>');
        return;
    }
    if (pathname === '/') pathname = '/index.html';
    const file = resolveTarget(pathname);
    if (!file) { res.writeHead(404); res.end('not found'); return; }
    fs.stat(file, (err, stat) => {
        if (err || !stat.isFile()) { res.writeHead(404); res.end('not found'); return; }
        sendRange(req, res, file, stat);
    });
});

server.listen(port, '127.0.0.1', () => {
    console.log(`Lokarta in-browser demo: http://localhost:${port}/`);
});
