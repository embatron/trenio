// Nitro records each public file's size while it builds, then sends that
// number as Content-Length. A later change to the file (a sync, a copied
// asset) leaves the name in place and the table short. The browser stops at
// the declared length, so a module arrives cut off and still answers 200.
// The handler has to announce the bytes it actually read.

import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const MARK = "trenio-asset-bytes";

const sourceHandler = `export default defineHandler(async (event) => {
	if (event.req.method && !METHODS.has(event.req.method)) {
		return;
	}
	let id = decodePath(withLeadingSlash(withoutTrailingSlash(event.url.pathname)));
	let asset;
	const encodingHeader = event.req.headers.get("accept-encoding") || "";
	const encodings = [...encodingHeader.split(",").map((e) => EncodingMap[e.trim()]).filter(Boolean).sort(), ""];
	for (const encoding of encodings) {
		for (const _id of [id + encoding, joinURL(id, "index.html" + encoding)]) {
			const _asset = getAsset(_id);
			if (_asset) {
				asset = _asset;
				id = _id;
				break;
			}
		}
	}
	if (!asset) {
		if (isPublicAssetURL(id)) {
			event.res.headers.delete("Cache-Control");
			throw new HTTPError({ status: 404 });
		}
		return;
	}
	if (encodings.length > 1) {
		event.res.headers.append("Vary", "Accept-Encoding");
	}
	// ${MARK}: the table is a hint. The response length is the buffer just read.
	const body = await readAsset(id);
	const size = body?.length ?? 0;
	const matchesTable = size === asset.size;
	const ifNotMatch = event.req.headers.get("if-none-match") === asset.etag;
	if (matchesTable && ifNotMatch) {
		event.res.status = 304;
		event.res.statusText = "Not Modified";
		return "";
	}
	const ifModifiedSinceH = event.req.headers.get("if-modified-since");
	const mtimeDate = new Date(asset.mtime);
	if (matchesTable && ifModifiedSinceH && asset.mtime && new Date(ifModifiedSinceH) >= mtimeDate) {
		event.res.status = 304;
		event.res.statusText = "Not Modified";
		return "";
	}
	if (asset.type) {
		event.res.headers.set("Content-Type", asset.type);
	}
	if (matchesTable && asset.etag && !event.res.headers.has("ETag")) {
		event.res.headers.set("ETag", asset.etag);
	}
	if (!matchesTable && size > 0) {
		const digest = createHash("sha1").update(body).digest("hex").slice(0, 16);
		event.res.headers.set("ETag", \`"\${size.toString(16)}-\${digest}"\`);
		event.res.headers.set("Cache-Control", "no-cache");
	}
	if (matchesTable && asset.mtime && !event.res.headers.has("Last-Modified")) {
		event.res.headers.set("Last-Modified", mtimeDate.toUTCString());
	}
	if (asset.encoding && !event.res.headers.has("Content-Encoding")) {
		event.res.headers.set("Content-Encoding", asset.encoding);
	}
	if (size > 0 && !event.res.headers.has("Content-Length")) {
		event.res.headers.set("Content-Length", String(size));
	}
	return body;
});
`;

function patchSource(file) {
  const text = readFileSync(file, "utf8");
  if (text.includes(MARK)) return false;
  const start = text.indexOf("export default defineHandler");
  if (start < 0) throw new Error(`Nitro static handler not found in ${file}`);
  let next = text.slice(0, start) + sourceHandler;
  if (!next.includes('from "node:crypto"')) {
    next = `import { createHash } from "node:crypto";\n${next}`;
  }
  writeFileSync(file, next);
  return true;
}

// The built server is one line per statement. Patch that shape too, so a
// bundle that was already emitted keeps the same contract.
function patchBundle(file) {
  const text = readFileSync(file, "utf8");
  if (text.includes(MARK)) return false;
  const start = text.indexOf("var static_default = defineHandler((event) => {");
  if (start < 0) throw new Error(`Built static handler not found in ${file}`);
  const end = text.indexOf("return readAsset(id);", start);
  if (end < 0) throw new Error(`Built static handler has no readAsset return in ${file}`);
  const next = text.indexOf("});", end);
  if (next < 0) throw new Error(`Built static handler does not close in ${file}`);
  const replacement = `var static_default = defineHandler(async (event) => {
	if (event.req.method && !METHODS.has(event.req.method)) return;
	let id = decodePath(withLeadingSlash(withoutTrailingSlash(event.url.pathname)));
	let asset;
	const encodings = [...(event.req.headers.get("accept-encoding") || "").split(",").map((e) => EncodingMap[e.trim()]).filter(Boolean).sort(), ""];
	for (const encoding of encodings) for (const _id of [id + encoding, joinURL(id, "index.html" + encoding)]) {
		const _asset = getAsset(_id);
		if (_asset) {
			asset = _asset;
			id = _id;
			break;
		}
	}
	if (!asset) {
		if (isPublicAssetURL(id)) {
			event.res.headers.delete("Cache-Control");
			throw new HTTPError({ status: 404 });
		}
		return;
	}
	if (encodings.length > 1) event.res.headers.append("Vary", "Accept-Encoding");
	// ${MARK}: the table is a hint. The response length is the buffer just read.
	const body = await readAsset(id);
	const size = body?.length ?? 0;
	const matchesTable = size === asset.size;
	if (matchesTable && event.req.headers.get("if-none-match") === asset.etag) {
		event.res.status = 304;
		event.res.statusText = "Not Modified";
		return "";
	}
	const ifModifiedSinceH = event.req.headers.get("if-modified-since");
	const mtimeDate = new Date(asset.mtime);
	if (matchesTable && ifModifiedSinceH && asset.mtime && new Date(ifModifiedSinceH) >= mtimeDate) {
		event.res.status = 304;
		event.res.statusText = "Not Modified";
		return "";
	}
	if (asset.type) event.res.headers.set("Content-Type", asset.type);
	if (matchesTable && asset.etag && !event.res.headers.has("ETag")) event.res.headers.set("ETag", asset.etag);
	if (!matchesTable && size > 0) {
		const { createHash } = await import("node:crypto");
		const digest = createHash("sha1").update(body).digest("hex").slice(0, 16);
		event.res.headers.set("ETag", \`"\${size.toString(16)}-\${digest}"\`);
		event.res.headers.set("Cache-Control", "no-cache");
	}
	if (matchesTable && asset.mtime && !event.res.headers.has("Last-Modified")) event.res.headers.set("Last-Modified", mtimeDate.toUTCString());
	if (asset.encoding && !event.res.headers.has("Content-Encoding")) event.res.headers.set("Content-Encoding", asset.encoding);
	if (size > 0 && !event.res.headers.has("Content-Length")) event.res.headers.set("Content-Length", String(size));
	return body;
});`;
  writeFileSync(file, text.slice(0, start) + replacement + text.slice(next + 3));
  return true;
}

const bundleFlag = process.argv.indexOf("--bundle");
if (bundleFlag >= 0) {
  const file = process.argv[bundleFlag + 1];
  if (!file) throw new Error("--bundle needs the built server file");
  const changed = patchBundle(file);
  console.log(changed ? `patched ${file}` : `already patched ${file}`);
} else {
  const file = new URL("../node_modules/nitro/dist/runtime/internal/static.mjs", import.meta.url);
  const changed = patchSource(file);
  console.log(changed ? "patched nitro static handler" : "nitro static handler already patched");
}
