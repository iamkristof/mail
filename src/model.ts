export const pullup = document.documentElement.dataset.pullup!;
export const workspacesURL = pullup + "/dashboard/host/workspaces";
export const manage = (slug: string) =>
  pullup +
  "/dashboard/host/inbox?manage=1&workspace=" +
  encodeURIComponent(slug);
export const signin = (slug?: string) =>
  "/signin" + (slug ? "?workspace=" + encodeURIComponent(slug) : "");
export type User = { id: string; name: string };
export type Workspace = { name: string; slug: string };
export type Directory = { profile: User; workspaces: Workspace[] };
export type Box = {
  id: string;
  address: string;
  kind: "included" | "extra";
  canSend: boolean;
};
export type Member = User & {
  role: string;
  access: "none" | "view" | "reply";
  owner: boolean;
  username: string | null;
};
export type Settings = {
  workspace: string;
  eligible: boolean;
  owner: boolean;
  ownerName: string;
  ownerUsername?: string;
  domain: string;
  shared: null | {
    enabled: boolean;
    address: string;
    forwarding: string | null;
  };
  mailboxes: Box[];
  members: Member[];
  extraPrice: number;
};
export type Message = {
  id: string;
  from_address: string;
  from_name: string | null;
  to_address: string;
  direction: "outbound" | "inbound";
  received_at: string;
  subject: string;
  body?: string;
  preview: string;
  is_read: boolean;
  is_archived: boolean;
  attachmentCount?: number;
};
export type Thread = {
  threadKey: string;
  counterpartyName: string | null;
  subject: string;
  lastAt: string;
  messages: Message[];
  unread: number;
};
export type Listing = {
  threads: Thread[];
  nextCursor: string | null;
  unreadCount: number;
  canSend: boolean;
};
export type History = { messages: Message[]; nextCursor: string | null };
export type Draft = {
  key: string;
  to: string;
  subject: string;
  body: string;
  inReplyToId?: string;
  context?: string;
  uncertain?: boolean;
};
export class Failure extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export async function request<T>(
  path: string,
  signal?: AbortSignal,
  method = "GET",
  data?: unknown,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch("/api/" + path, {
      signal,
      cache: "no-store",
      redirect: "error",
      method,
      headers: data ? { "Content-Type": "application/json" } : {},
      body: data ? JSON.stringify(data) : undefined,
    });
  } catch {
    throw new Failure(
      0,
      navigator.onLine
        ? "Could not reach Mail. Try again."
        : "You’re offline. Reconnect to refresh Mail.",
    );
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload)
    throw new Failure(
      res.status,
      payload?.error || "Mail is unavailable. Try again.",
    );
  return payload as T;
}
export function mergeRows(first: Thread[], second: Thread[]) {
  const all = new Map(first.map((t) => [t.threadKey, t]));
  for (const row of second) {
    const old = all.get(row.threadKey);
    if (!old) all.set(row.threadKey, row);
    else {
      const messages = Array.from(
        new Map(
          [...row.messages, ...old.messages].map((m) => [m.id, m]),
        ).values(),
      );
      all.set(row.threadKey, {
        ...old,
        messages,
        unread: messages.filter((m) => m.direction === "inbound" && !m.is_read)
          .length,
      });
    }
  }
  return Array.from(all.values());
}
export function shortDate(at: string) {
  const d = new Date(at);
  return new Intl.DateTimeFormat(
    "en-GB",
    d.toDateString() === new Date().toDateString()
      ? { hour: "2-digit", minute: "2-digit" }
      : { day: "numeric", month: "short" },
  ).format(d);
}
export const initials = (s: string) =>
  s
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
