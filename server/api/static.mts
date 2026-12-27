import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, resolve, sep } from "node:path";

const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".ico": "image/vnd.microsoft.icon",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".pdf": "application/pdf",
};

/** Serve SPA routes separately from assets so missing scripts never receive HTML. */
export function serveStatic(
  req: IncomingMessage,
  res: ServerResponse,
  directory: string,
  pathname: string,
) {
  const root = resolve(directory);
  const target = resolve(root, pathname.slice(1) || "index.html");
  const inside = (path: string) => path.startsWith(root + sep);
  if (!inside(target)) return failure(403, "Invalid path");
  const isFile = (path: string) => existsSync(path) && statSync(path).isFile();
  let file = target;
  if (!isFile(file)) {
    if (extname(pathname) || /^\/(assets|fonts|icons)(\/|$)/.test(pathname))
      return failure(404, "Asset not found");
    file = join(root, "index.html");
  }
  if (!isFile(file)) return failure(404, "Build the frontend with npm run build");
  // A public-directory symlink must not expose files outside the static root.
  if (!realpathSync(file).startsWith(realpathSync(root) + sep)) return failure(403, "Invalid path");
  const body = readFileSync(file);
  const etag = '"' + createHash("sha256").update(body).digest("base64url") + '"';
  const immutable = /^\/assets\/[^/]+-[\w-]{8,}\.[\w]+$/.test(pathname);
  const headers = {
    "content-type": mime[extname(file).toLowerCase()] || "application/octet-stream",
    "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
    etag,
    "x-content-type-options": "nosniff",
    "referrer-policy": "same-origin",
    "content-security-policy":
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  };
  const matches = req.headers["if-none-match"]?.split(",").some((value) => {
    const tag = value.trim().replace(/^W\//, "");
    return tag === "*" || tag === etag;
  });
  if (matches) {
    res.writeHead(304, headers);
    return res.end();
  }
  res.writeHead(200, { ...headers, "content-length": body.length });
  res.end(req.method === "HEAD" ? undefined : body);

  function failure(status: number, error: string) {
    res.writeHead(status, {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    });
    res.end(req.method === "HEAD" ? undefined : error);
  }
}
