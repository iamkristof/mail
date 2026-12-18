import { convert } from "html-to-text";
const id = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const slug = /^[a-z0-9][a-z0-9-]{1,39}$/;
const thread = /^[^\u0000-\u001f\u007f]{1,320}$/;
const cursor = /^[A-Za-z0-9_-]{1,512}$/;
const inbox = "/api/host/inbox";
const boxes = "/api/host/mailboxes";
type Rules = Record<string, RegExp>;
const routes: Record<string, [Rules, string[]]> = {
  "GET /api/mail/workspaces": [{}, []],
  ["GET " + boxes]: [{ workspace: slug }, ["workspace"]],
  ["POST " + boxes]: [{}, []],
  ["PATCH " + boxes]: [{}, []],
  ["GET " + inbox]: [
    {
      mailboxId: id,
      workspace: slug,
      folder: /^(inbox|unread|sent|spam)$/,
      archived: /^true$/,
      search: /^[^\x00-\x1f]{1,100}$/,
      cursor,
    },
    ["workspace", "mailboxId"],
  ],
  ["GET " + inbox + "/history"]: [
    { workspace: slug, mailboxId: id, thread, folder: /^spam$/, cursor },
    ["workspace", "mailboxId", "thread"],
  ],
  ["PATCH " + inbox]: [
    { workspace: slug, mailboxId: id },
    ["workspace", "mailboxId"],
  ],
  ["POST " + inbox + "/send"]: [{}, []],
  "POST /api/auth/logout": [{}, []],
};
export function session(cookie = "") {
  const matches = cookie
    .split(";")
    .map((c) => c.trim())
    .filter((c) => c.startsWith("pullup_session="));
  return matches.length === 1 &&
    id.test(matches[0].slice("pullup_session=".length))
    ? matches[0]
    : null;
}
export function allowed(method: string, path: string, params: URLSearchParams) {
  const route = routes[method + " " + path];
  if (!route) return false;
  const [rules, required] = route;
  for (const [key, value] of params)
    if (
      !Object.hasOwn(rules, key) ||
      params.getAll(key).length !== 1 ||
      !rules[key].test(value)
    )
      return false;
  return (
    required.every((k) => params.has(k)) &&
    !(params.has("folder") && params.has("archived"))
  );
}
export function validBody(
  method: string,
  path: string,
  b: Record<string, unknown>,
) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return false;
  const only = (...keys: string[]) =>
    Object.keys(b).every((k) => keys.includes(k));
  const str = (v: unknown, re: RegExp) => typeof v === "string" && re.test(v);
  if (path === "/api/auth/logout") return only();
  if (path === inbox) {
    const target =
      ("id" in b && !("threadKey" in b) && str(b.id, id)) ||
      (!("id" in b) && str(b.threadKey, thread));
    if ("is_spam" in b)
      return (
        only("id", "is_spam") && str(b.id, id) && typeof b.is_spam === "boolean"
      );
    return (
      target &&
      !(b.id && b.threadKey) &&
      only("id", "threadKey", "is_read", "is_archived") &&
      ("is_read" in b || "is_archived" in b) &&
      ["is_read", "is_archived"].every(
        (k) => !(k in b) || typeof b[k] === "boolean",
      )
    );
  }
  if (!str(b.workspace, slug)) return false;
  if (path === boxes) {
    if (method === "POST")
      return (
        only("workspace", "kind", "localPart") &&
        b.kind === "shared" &&
        str(b.localPart, /^[\w.-]{2,40}$/)
      );
    return (
      (only("workspace", "action", "profileId", "access") &&
        b.action === "access" &&
        str(b.profileId, id) &&
        str(b.access, /^(none|view|reply)$/)) ||
      (only("workspace", "enabled") && typeof b.enabled === "boolean") ||
      (only("workspace", "forwarding") &&
        str(b.forwarding, /^[^\r\n,;]{0,254}$/))
    );
  }
  return (
    path === inbox + "/send" &&
    only("mailboxId", "workspace", "to", "subject", "body", "inReplyToId") &&
    str(b.mailboxId, id) &&
    (!("inReplyToId" in b) || str(b.inReplyToId, id)) &&
    str(b.to, /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/) &&
    String(b.to).length <= 254 &&
    str(b.subject, /^[^\r\n]{1,200}$/) &&
    typeof b.body === "string" &&
    !!b.body.trim() &&
    b.body.length <= 30000
  );
}
// Keep markup, headers, billing data and moderation internals outside the browser.
function message(m: Record<string, unknown>, full: boolean) {
  const {
    id,
    direction,
    from_name,
    from_address,
    to_address,
    received_at,
    subject,
    is_read,
    is_archived,
    attachmentCount,
    preview,
  } = m;
  const body = full
    ? String(m.text_body || "").trim() ||
      convert(String(m.html_body || ""), {
        wordwrap: false,
        selectors: [
          { selector: "img", format: "skip" },
          { selector: "a", options: { ignoreHref: true } },
          { selector: "script", format: "skip" },
          { selector: "style", format: "skip" },
        ],
      })
    : undefined;
  return {
    id,
    direction,
    from_name,
    from_address,
    to_address,
    received_at,
    subject,
    is_read,
    is_archived,
    attachmentCount,
    preview,
    body,
  };
}
export function present(path: string, method: string, data: any) {
  if (path === boxes && method === "GET") {
    const {
      workspace,
      owner,
      shared,
      mailboxes,
      domain,
      eligible,
      members,
      extraPrice,
      ownerName,
      ownerUsername,
    } = data;
    return {
      workspace,
      owner,
      shared,
      mailboxes,
      domain,
      eligible,
      members,
      extraPrice,
      ownerName,
      ownerUsername,
    };
  }
  if (method === "GET" && path === inbox)
    return {
      canSend: data.canSend,
      unreadCount: data.unreadCount,
      nextCursor: data.nextCursor,
      threads: data.threads.map((t: any) => ({
        ...t,
        messages: t.messages.map((m: any) => message(m, false)),
      })),
    };
  if (path === inbox + "/history")
    return {
      messages: data.messages.map((m: any) => message(m, true)),
      nextCursor: data.nextCursor,
    };
  if (path === inbox + "/send")
    return { status: data.status, warning: data.warning };
  return data;
}
