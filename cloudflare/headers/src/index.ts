// Adds COOP/COEP to the GitHub Pages responses for locahost.app so the
// in-browser VM page is cross-origin isolated (SharedArrayBuffer, worker
// mode, multi-CPU).
//
// The distro image is content-addressed (distros/lokarta-<sha16>.erofs.zip):
//  - GitHub Pages' ETag is size+mtime, which can drift behind Cloudflare's
//    edge cache; the name carries the content hash, so use it as the ETag and
//    cache the response immutably in the browser.
//  - Bypass the edge cache per request while preserving Range: cached full
//    200 responses break the browser's range reader. The browser cache
//    (force-cache in the SDK) still keeps the ranges locally.
//  - Strip If-Range with our synthetic ETag: the origin has a different ETag
//    and would answer 200 instead of 206.

const DISTRO = /^\/distros\/lokarta-([0-9a-f]{16})\.erofs\.zip$/;

export default {
	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);
		const m = DISTRO.exec(url.pathname);
		let upstream: Response;
		if (m) {
			const target = new URL(url);
			target.searchParams.set("__lkt_nocache", crypto.randomUUID());
			const headers = new Headers(request.headers);
			headers.delete("if-range");
			upstream = await fetch(new Request(target, { method: request.method, headers }));
		} else {
			upstream = await fetch(request);
		}
		if (upstream.webSocket) return upstream;
		const headers = new Headers(upstream.headers);
		headers.set("cross-origin-opener-policy", "same-origin");
		headers.set("cross-origin-embedder-policy", "require-corp");
		if (m) {
			headers.set("etag", `"${m[1]}"`);
			headers.set("cache-control", "public, max-age=31536000, immutable");
			headers.delete("expires");
			headers.delete("last-modified");
			headers.set("cross-origin-resource-policy", "same-origin");
		}
		if (url.pathname === "/distros/manifest.json") {
			headers.set("cache-control", "no-store");
		}
		return new Response(upstream.body, {
			status: upstream.status,
			statusText: upstream.statusText,
			headers,
		});
	},
} satisfies ExportedHandler;
