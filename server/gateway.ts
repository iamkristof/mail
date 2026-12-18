import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { readFileSync } from "node:fs";
import { allowed, session, validBody, present } from "./contract.ts";
const types: Record<string, string> = {
  "index.html": "text/html; charset=utf-8",
  "app.css": "text/css",
  "app.js": "text/javascript",
  "mark.png": "image/png",
  "inter.woff2": "font/woff2",
  "Inter-LICENSE.txt": "text/plain",
};
const limit = 192 * 1024;
function origin(value: string | undefined, production: boolean) {
  const u = new URL(value || "");
  if (
    u.origin !== value ||
    !(
      u.protocol === "https:" ||
      (!production &&
        u.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))
    )
  )
    throw Error("Expected a secure origin without a trailing slash");
  return u.origin;
}
async function json(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new RangeError();
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}
export function gateway(
  env: NodeJS.ProcessEnv,
  assets: string,
  upstream: typeof fetch = fetch,
) {
  const production = env.NODE_ENV === "production";
  const app = origin(env.APP_URL, production),
    api = origin(env.PULLUP_API_ORIGIN, production);
  if (app === api) throw Error("Mail and Pullup require separate origins");
  const files = new Map(
    Object.keys(types).map((name) => [name, readFileSync(assets + "/" + name)]),
  );
  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'",
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    if (production)
      res.setHeader("Strict-Transport-Security", "max-age=31536000");
    const reply = (status: number, data: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    const fail = (code: number, error = "Invalid Mail request.") =>
      reply(code, { error });
    const method = req.method || "",
      raw = req.url || "";
    if (!/^\/(?!\/)/.test(raw) || raw.length > 4096 || raw.includes("\\"))
      return fail(400);
    const { pathname: path, searchParams: params } = new URL(raw, app);
    if (path !== raw.split("?")[0]) return fail(400);
    if (method === "GET") {
      if (path === "/healthz") return reply(200, { ok: true });
      if (path === "/signin") {
        const to = new URL("/api/mail/authorize", api);
        to.searchParams.set("mode", "standalone");
        if (params.size) {
          if (!allowed("GET", "/api/host/mailboxes", params)) return fail(400);
          to.searchParams.set("workspace", params.get("workspace")!);
        }
        res.writeHead(303, { Location: to.href });
        return res.end();
      }
      const page = path === "/" || path === "/about";
      const name = page ? "index.html" : path.slice(1);
      if (files.has(name)) {
        res.writeHead(200, { "Content-Type": types[name] });
        return res.end(
          page
            ? files
                .get(name)!
                .toString()
                .replace(
                  '<html lang="en-GB">',
                  '<html lang="en-GB" data-pullup="' + api + '">',
                )
            : files.get(name),
        );
      }
    }
    if (!allowed(method, path, params)) return fail(404);
    const write = method !== "GET";
    if (write && req.headers.origin !== app)
      return fail(403, "Open this action from Mail.");
    const cookie = session(req.headers.cookie);
    if (!cookie) return fail(401, "Sign in to continue.");
    const headers: Record<string, string> = {
      cookie,
      accept: "application/json",
    };
    let body: string | undefined;
    if (write) {
      if (
        req.headers["content-type"]?.split(";")[0] !== "application/json" ||
        req.headers["content-encoding"]
      )
        return fail(415);
      if (Number(req.headers["content-length"]) > limit) return fail(413);
      try {
        const b = await json(req);
        if (!validBody(method, path, b))
          return fail(400, "Check the fields and try again.");
        body = JSON.stringify(b);
      } catch (e) {
        return fail(e instanceof RangeError ? 413 : 400);
      }
      headers.origin = api;
      headers["content-type"] = "application/json";
    }
    const url = new URL(path, api);
    url.search = params.toString();
    const controller = new AbortController();
    if (!write) res.on("close", () => controller.abort());
    try {
      const response = await upstream(url, {
        method,
        body,
        headers,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(path.endsWith("/send") ? 60000 : 20000),
        ]),
      });
      if (
        !response.headers.get("content-type")?.includes("application/json") ||
        response.status < 200 ||
        (response.status >= 300 && response.status < 400)
      )
        return fail(502, "Pullup is unavailable.");
      const data = await response.json();
      if (!response.ok) {
        const messages: Record<number, string> = {
          401: "Sign in again to continue.",
          403: "Access changed. Check your workspace permissions.",
          404: "This mailbox or conversation is unavailable.",
          429: "Too many requests. Wait a moment and retry.",
        };
        return fail(
          response.status,
          messages[response.status] ||
            ([400, 409, 422].includes(response.status)
              ? String(data.reason || data.error || "Check the fields.").slice(
                  0,
                  350,
                )
              : "Pullup is temporarily unavailable."),
        );
      }
      if (path === "/api/auth/logout") {
        if (data.success !== true) return fail(502);
        res.setHeader(
          "Set-Cookie",
          "pullup_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax" +
            (production ? "; Secure; Domain=.pullup.at" : ""),
        );
      }
      reply(response.status, present(path, method, data));
    } catch {
      return fail(502, "Could not reach Pullup. Try again.");
    }
  }
  return createServer(
    { maxHeaderSize: 16384, requestTimeout: 30000 },
    (req, res) => {
      void handle(req, res).catch(() => {
        if (!res.headersSent) res.writeHead(400);
        res.end();
      });
    },
  );
}
