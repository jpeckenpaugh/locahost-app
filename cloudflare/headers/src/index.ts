// Adds COOP/COEP to the GitHub Pages responses for locahost.app so the
// in-browser VM page is cross-origin isolated (SharedArrayBuffer, worker
// mode, multi-CPU). Also keeps cache behaviour coherent on this zone:
//
//  - The distro image is content-addressed (distros/lokarta-<sha16>.erofs.zip):
//    use its hash as ETag and cache immutably. Bypass the edge cache per
//    request while preserving Range (cached full 200s break the browser's
//    range reader); strip If-Range since the origin ETag differs.
//  - Small mutable entry files (HTML/JS, the manifest, the service worker)
//    are bypassed from edge cache and served no-store so deploys (and shim
//    updates) are picked up immediately.

const DISTRO = /^\/distros\/lokarta-([0-9a-f]{16})\.erofs\.zip$/;
const NO_STORE = /^\/(?:|index\.html|app\.js|vm-sw\.js|vm-ws\.js|wsrelay\.js|distros\/manifest\.json)$/;

export default {
	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);
		const distro = DISTRO.exec(url.pathname);
		const bypass = distro || NO_STORE.test(url.pathname);
		let upstream: Response;
		if (bypass) {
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
		if (distro) {
			headers.set("etag", `"${distro[1]}"`);
			headers.set("cache-control", "public, max-age=31536000, immutable");
			headers.delete("expires");
			headers.delete("last-modified");
			headers.set("cross-origin-resource-policy", "same-origin");
		} else if (NO_STORE.test(url.pathname)) {
			headers.set("cache-control", "no-store");
			headers.delete("etag");
			headers.delete("expires");
			headers.delete("last-modified");
		}
		return new Response(upstream.body, {
			status: upstream.status,
			statusText: upstream.statusText,
			headers,
		});
	},
} satisfies ExportedHandler;
