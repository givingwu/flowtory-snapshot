import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";

const Options = z.object({
  host: z.enum(["127.0.0.1", "0.0.0.0", "::1"]),
  port: z.coerce.number().int().min(1).max(65535),
  origin: z.string().url(),
});
const hash = (value: string) => createHash("sha256").update(value).digest();
const loginPage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in · Flowtory</title><style>body{font:16px system-ui;max-width:420px;margin:12vh auto;padding:24px;color:#172033;background:#f8fafc}input,button{box-sizing:border-box;width:100%;padding:12px;margin:12px 0;font:inherit}button{background:#172033;color:white;border:0;border-radius:6px}label{display:block}p{line-height:1.6}</style><main><h1>Flowtory</h1><p>Sign in with your operator access token.<br>使用部署时生成的访问令牌登录。</p><form method="post" action="/auth/login"><label for="token">Access token / 访问令牌</label><input id="token" name="token" type="password" autocomplete="current-password" required minlength="32"><button>Sign in / 登录</button></form></main></html>`;

/** Single-operator authentication; never trusts forwarded headers or sends secrets to the client. */
export class AccessPolicy {
  readonly host: string;
  readonly port: number;
  readonly origin: string;
  private secret: Buffer | null;
  private sessions = new Map<string, number>();
  private failures = new Map<string, { count: number; until: number }>();
  constructor(env: NodeJS.ProcessEnv = process.env) {
    const port = env.FLOWTORY_PORT || env.FLOWCRAFT_PORT || "4173";
    const options = Options.parse({
      host: env.FLOWTORY_BIND_HOST || "127.0.0.1",
      port,
      origin: env.FLOWTORY_PUBLIC_ORIGIN || `http://127.0.0.1:${port}`,
    });
    const url = new URL(options.origin);
    if (
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      !["http:", "https:"].includes(url.protocol)
    )
      throw Error("FLOWTORY_PUBLIC_ORIGIN must contain only an HTTP(S) origin");
    this.origin = url.origin;
    this.host = options.host;
    this.port = options.port;
    const token = env.FLOWTORY_AUTH_TOKEN_FILE
      ? readFileSync(env.FLOWTORY_AUTH_TOKEN_FILE, "utf8").trim()
      : "";
    if (env.FLOWTORY_AUTH_TOKEN_FILE && token.length < 32)
      throw Error("Access token file must contain at least 32 characters");
    this.secret = token ? hash(token) : null;
    if (
      (this.host === "0.0.0.0" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) &&
      !this.secret
    )
      throw Error("Network access requires FLOWTORY_AUTH_TOKEN_FILE");
    if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) && url.protocol !== "https:")
      throw Error("Remote access requires an HTTPS public origin");
  }
  matches(req: IncomingMessage) {
    return (
      req.headers.host === new URL(this.origin).host &&
      (!req.headers.origin || req.headers.origin === this.origin) &&
      req.headers["sec-fetch-site"] !== "cross-site"
    );
  }
  authenticated(req: IncomingMessage) {
    if (!this.secret) return true;
    const cookie = req.headers.cookie
      ?.split(";")
      .map((p) => p.trim())
      .find((p) => p.startsWith("flowtory_session="))
      ?.slice(17);
    const expires = cookie ? this.sessions.get(cookie) : undefined;
    if (!expires || expires <= Date.now()) {
      if (cookie) this.sessions.delete(cookie);
      return false;
    }
    return true;
  }
  private headers() {
    return {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy":
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    };
  }
  async handle(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (path === "/auth/logout" && req.method === "POST" && req.headers.origin === this.origin) {
      const cookie = req.headers.cookie
        ?.split(";")
        .map((p) => p.trim())
        .find((p) => p.startsWith("flowtory_session="))
        ?.slice(17);
      if (cookie) this.sessions.delete(cookie);
      res.writeHead(303, {
        location: "/auth/login",
        "set-cookie": "flowtory_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
      });
      res.end();
      return true;
    }
    if (path === "/auth/login" && req.method === "POST" && this.secret) {
      if (
        req.headers.origin !== this.origin ||
        !req.headers["content-type"]?.startsWith("application/x-www-form-urlencoded")
      ) {
        res.writeHead(403);
        res.end("Same-origin form required");
        return true;
      }
      const address = req.socket.remoteAddress || "unknown",
        now = Date.now();
      for (const [key, value] of this.failures) if (value.until < now) this.failures.delete(key);
      const attempts = this.failures.get(address);
      if (attempts && attempts.count >= 5) {
        res.writeHead(429, { "retry-after": "60" });
        res.end("Try again later");
        return true;
      }
      let data = "";
      for await (const chunk of req) {
        data += String(chunk);
        if (data.length > 4096) {
          res.writeHead(413);
          res.end();
          return true;
        }
      }
      if (!timingSafeEqual(hash(new URLSearchParams(data).get("token") || ""), this.secret)) {
        this.failures.set(address, { count: (attempts?.count || 0) + 1, until: now + 60000 });
        res.writeHead(401, this.headers());
        res.end(loginPage.replace("<form", "<p role=alert>Invalid token / 令牌错误</p><form"));
        return true;
      }
      this.failures.delete(address);
      for (const [key, expires] of this.sessions) if (expires < now) this.sessions.delete(key);
      if (this.sessions.size >= 100) this.sessions.delete(this.sessions.keys().next().value!);
      const session = randomBytes(32).toString("hex");
      this.sessions.set(session, now + 12 * 3600000);
      res.writeHead(303, {
        location: "/workflows",
        "cache-control": "no-store",
        "set-cookie": `flowtory_session=${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${this.origin.startsWith("https:") ? "; Secure" : ""}`,
      });
      res.end();
      return true;
    }
    if (!this.authenticated(req) || path === "/auth/login") {
      if (path.startsWith("/api")) {
        res.writeHead(401, { "content-type": "application/json", "cache-control": "no-store" });
        res.end(JSON.stringify({ error: "Sign in at /auth/login", loginUrl: "/auth/login" }));
      } else {
        res.writeHead(200, this.headers());
        res.end(loginPage);
      }
      return true;
    }
    return false;
  }
}
