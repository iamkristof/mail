import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { gateway } from "../server/gateway.ts";
import { session, allowed, present, validBody } from "../server/contract.ts";
const id = "11111111-1111-4111-8111-111111111111";
const origin = "https://mail.example.test",
  cookie = "pullup_session=" + id;
const env = {
  NODE_ENV: "production",
  APP_URL: origin,
  PULLUP_API_ORIGIN: "https://app.example.test",
};
test("Cookie isolation and method / parameter allowlist", () => {
  assert.equal(session("a=b; " + cookie + "; key=value"), cookie);
  for (const header of [
    "",
    "pullup_session=free",
    cookie + "; " + cookie,
    cookie + "\r\nX-Fake: yes",
  ])
    assert.equal(session(header), null);
  const q = new URLSearchParams({ workspace: "nights", mailboxId: id });
  assert.ok(allowed("GET", "/api/host/inbox", q));
  for (const bad of ["DELETE", "OPTIONS", "PUT", "TRACE"])
    assert.ok(!allowed(bad, "/api/host/inbox", q));
  q.append("workspace", "other");
  assert.ok(!allowed("GET", "/api/host/inbox", q));
  assert.ok(
    !validBody("PATCH", "/api/host/inbox", {
      threadKey: "guest@example.test",
      is_spam: true,
    }),
  );
  assert.ok(
    !validBody("PATCH", "/api/host/mailboxes", {
      workspace: "nights",
      profileId: id,
      access: "admin",
      action: "access",
    }),
  );
  const message = {
    workspace: "nights",
    mailboxId: id,
    to: "a@example.test",
    subject: "Welcome",
    body: "Hello",
  };
  assert.ok(validBody("POST", "/api/host/inbox/send", message));
  for (const change of [
    { from: "evil@example.test" },
    { to: "a@example.test,b@example.test" },
    { body: " " },
    { subject: "a".repeat(201) },
    { body: "a".repeat(30001) },
    { to: "x@x.test\nBcc:y" },
  ])
    assert.ok(
      !validBody("POST", "/api/host/inbox/send", { ...message, ...change }),
    );
});
test("No raw HTML, remote images or mail headers in rendered responses", () => {
  const data = present("/api/host/inbox/history", "GET", {
    messages: [
      {
        html_body:
          '<strong>Venue &amp; guest</strong><script>A</script><img src="https://tracking.test/">',
        headers: { cookie },
      },
      { text_body: "First", html_body: "Second" },
    ],
  });
  assert.deepEqual(
    data.messages.map((m: { body: string }) => m.body),
    ["Venue & guest", "First"],
  );
  assert.doesNotMatch(JSON.stringify(data), /tracking|pullup_session|script/);
});
test("Gateway controls origins, authentication, redirects, size, logout, health", async (t) => {
  for (const bad of [
    "https://x/path",
    "http://127.0.0.1",
    "https://x@host",
    "//x",
  ])
    assert.throws(() => gateway({ ...env, APP_URL: bad }, "dist/assets"));
  let calls = 0;
  const server = gateway(env, "dist/assets", async (input, init) => {
    calls++;
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("cookie"), cookie);
    assert.equal(headers.get("origin"), env.PULLUP_API_ORIGIN);
    assert.equal(init?.redirect, "error");
    assert.ok(!headers.has("x-forwarded-host"));
    assert.ok(!headers.has("authorization"));
    assert.equal(String(input), env.PULLUP_API_ORIGIN + "/api/auth/logout");
    return Response.json(
      { success: true },
      { headers: { "set-cookie": "untrusted=true" } },
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
  });
  const host =
    "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const get = (path: string) => fetch(host + path, { redirect: "manual" });
  assert.equal((await get("/healthz")).status, 200);
  assert.equal((await get("/api/mail/workspaces")).status, 401);
  assert.equal((await get("/api/mail/workspaces?profileId=1")).status, 404);
  assert.equal((await get("/signin?workspace=bad/path")).status, 400);
  assert.equal(
    (await get("/signin?workspace=nights")).headers.get("location"),
    env.PULLUP_API_ORIGIN +
      "/api/mail/authorize?mode=standalone&workspace=nights",
  );
  const post = (o: string, body = "{}") =>
    fetch(host + "/api/auth/logout", {
      method: "POST",
      headers: {
        cookie: "secret=b; " + cookie,
        origin: o,
        "content-type": "application/json",
        "x-forwarded-host": "evil.test",
        authorization: "secret",
      },
      body,
    });
  for (const bad of ["null", "https://evil.test", origin + "/", ""])
    assert.equal((await post(bad)).status, 403);
  assert.equal((await post(origin, " ".repeat(200000))).status, 413);
  assert.equal((await post(origin, '{"profileId":1}')).status, 400);
  assert.equal(calls, 0);
  const res = await post(origin);
  assert.equal(res.status, 200);
  assert.equal(calls, 1);
  assert.match(
    res.headers.get("set-cookie")!,
    /^pullup_session=;.*Max-Age=0;.*Domain=.pullup.at$/,
  );
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  assert.match(
    res.headers.get("content-security-policy")!,
    /frame-ancestors 'none'/,
  );
});
