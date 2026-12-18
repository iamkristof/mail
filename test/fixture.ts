// Synthetic upstream injected by the test runner only. No provider access.
export const id = (n: number) =>
  "aaaaaaab-1234-4555-8444-" + n.toString().padStart(12, "0");
const sample = [
  [
    "Maya Chen",
    "Can we arrive after 10?",
    "Hi Nights team,\n\nOur train is running a little late. Will we still be able to get in around 10:30? We’ve got four tickets for tonight.\n\nThanks,\nMaya",
  ],
  [
    "Jordan Ellis",
    "Guest list for Friday",
    "Could you confirm the names on our guest list?",
  ],
  [
    "Aisha Khan",
    "Booking a table for six",
    "Do you have space for six by the stage?",
  ],
  [
    "Noah Taylor",
    "Set times for tonight",
    "What time does the opening act go on?",
  ],
  [
    "Leah Wright",
    "Accessibility at the venue",
    "Is there a step-free entrance?",
  ],
  ["Sam Cooper", "Photography request", "I’m reaching out about a photo pass."],
  ["Isla Patel", "Found my jacket!", "Thanks for all your help last night."],
  ["Ben Lau", "Ticket transfer", "Can I change the name on my ticket?"],
];
export function fixture() {
  const date = (n: number) =>
    new Date(Date.UTC(2026, 11, 18, 21, 14 - n * 14)).toISOString();
  const messages = Array.from({ length: 168 }, (_, n) => {
    const [name, subject, text] = sample[n] || [
      "Guest " + n,
      "Question " + n,
      "Message " + n,
    ];
    const address =
      (n === 167
        ? "maya"
        : n > 108
          ? "ben"
          : name.split(" ")[0].toLowerCase() + (n > 7 ? n : "")) +
      "@example.test";
    return {
      id: id(n + 100),
      thread_key: address,
      from_address: address,
      to_address: "nights@pullup.my",
      direction: "inbound",
      from_name: name,
      subject,
      text_body: n === 1 ? "" : text,
      html_body:
        n === 1
          ? '<p>Welcome &amp; hello</p><img src="https://track.invalid/">'
          : "",
      preview: text.split("\n").filter(Boolean).join(" "),
      is_read: n > 2,
      is_archived: false,
      is_spam: n === 167,
      received_at: date(n),
      attachmentCount: n === 1 ? 1 : 0,
    };
  });
  const state = {
    access: "owner",
    workspaceCount: 2,
    eligible: true,
    shared: true,
    disabled: false,
    sends: 0,
    writes: 0,
    fail: 0,
    delay: 0,
    warning: false,
    slowHistory: 0,
    grant: "view",
    forwarding: "",
    accessError: 0,
    reads: 0,
  };
  const handler: typeof fetch = async (input, init) => {
    const u = new URL(String(input)),
      p = u.searchParams,
      path = u.pathname;
    const b = JSON.parse(String(init?.body || "{}")),
      get = init?.method === "GET";
    const fail = (code: number) =>
      Response.json({ error: "Please revise the message." }, { status: code });
    if (state.access === "expired") return fail(401);
    const slug = p.get("workspace") || b.workspace,
      second = slug === "friday";
    if (path.endsWith("/logout")) return Response.json({ success: true });
    if (path.endsWith("/workspaces"))
      return Response.json({
        profile: { name: "Robin Lane", id: id(1) },
        workspaces: [
          { name: "Nights", slug: "nights" },
          { name: "Friday Club", slug: "friday" },
        ].slice(0, state.workspaceCount),
      });
    if (state.access === "removed") return fail(403);
    if (!get) state.writes++;
    const owner = state.access === "owner",
      canSend = ["owner", "sender"].includes(state.access);
    const visible =
      state.access !== "none" &&
      !state.disabled &&
      state.eligible &&
      state.shared;
    const domain = "pullup.my",
      address = slug + "@" + domain;
    if (path.endsWith("/mailboxes")) {
      if (!get) {
        if (!owner) return fail(403);
        if (state.accessError) return fail(state.accessError);
        if (b.localPart === "reserved") return fail(409);
        if (b.localPart) state.shared = true;
        if (b.enabled != null) state.disabled = !b.enabled;
        if (b.access) state.grant = b.access;
        if (b.forwarding != null) state.forwarding = b.forwarding;
        return Response.json({ success: true });
      }
      return Response.json({
        owner,
        workspace: second ? "Friday Club" : "Nights",
        ownerName: "Robin Lane",
        eligible: state.eligible,
        domain,
        shared:
          owner && state.shared
            ? {
                address,
                enabled: !state.disabled,
                forwarding: state.forwarding,
              }
            : null,
        mailboxes: visible
          ? [{ address, id: id(second ? 3 : 2), kind: "included", canSend }]
          : [],
        members: [
          { id: id(1), name: "Robin Lane", role: "owner", owner: true },
          {
            id: id(7),
            name: "Rae Green",
            role: "member",
            owner: false,
            access: state.grant,
          },
        ],
      });
    }
    if (!visible || (!get && !canSend)) return fail(403);
    if (!get) {
      if (path.endsWith("/send")) {
        state.sends++;
        await new Promise((r) => setTimeout(r, 120));
        if (state.fail) return fail(state.fail);
        messages.unshift({
          ...messages[0],
          id: id(500 + state.sends),
          direction: "outbound",
          from_address: address,
          from_name: "Nights",
          is_spam: false,
          is_archived: false,
          to_address: b.to,
          thread_key: b.to,
          text_body: b.body,
          subject: b.subject,
          preview: b.body,
          is_read: true,
          received_at: date(-state.sends),
        });
        return Response.json({
          status: "sent",
          warning: state.warning
            ? "Sent, but history could not be updated. Do not resend."
            : undefined,
        });
      }
      for (const m of messages) {
        if (b.id ? b.id !== m.id : m.thread_key !== b.threadKey || m.is_spam)
          continue;
        if (b.is_spam !== undefined) {
          m.is_spam = b.is_spam;
          if (!b.is_spam) m.is_archived = false;
        }
        if (b.is_read !== undefined) m.is_read = b.is_read;
        if (b.is_archived !== undefined) m.is_archived = b.is_archived;
      }
      return Response.json({ status: "updated" });
    }
    const folder = p.get("folder"),
      start = Number(p.get("cursor") || 0);
    const all = messages.filter(
      (m) => m.is_spam === (folder === "spam") && !second,
    );
    if (path.endsWith("/history")) {
      await new Promise((r) => setTimeout(r, state.slowHistory));
      const rows = all.filter((m) => m.thread_key === p.get("thread"));
      return Response.json({
        messages: rows.slice(start, start + 50).reverse(),
        nextCursor: rows.length > start + 50 ? String(start + 50) : null,
      });
    }
    state.reads++;
    await new Promise((r) => setTimeout(r, state.delay));
    const rows = all.filter(
      (m) =>
        m.is_archived === p.has("archived") &&
        (folder === "sent"
          ? m.direction === "outbound"
          : m.direction === "inbound") &&
        (folder !== "unread" || !m.is_read) &&
        [m.from_address, m.to_address, m.from_name, m.text_body, m.subject]
          .join(" ")
          .toLowerCase()
          .includes((p.get("search") || "").toLowerCase()),
    );
    const grouped = new Map<string, typeof messages>();
    for (const row of rows.slice(start, start + 100)) {
      const list = grouped.get(row.thread_key) || [];
      list.unshift(row);
      grouped.set(row.thread_key, list);
    }
    return Response.json({
      threads: [...grouped.entries()].map(([threadKey, items]) => ({
        threadKey,
        messages: items,
        unread: items.filter((m) => !m.is_read).length,
        subject: items.at(-1)!.subject,
        lastAt: items.at(-1)!.received_at,
        counterpartyName: items.at(-1)!.from_name,
      })),
      nextCursor: rows.length > start + 100 ? String(start + 100) : null,
      unreadCount: all.filter((m) => !m.is_read && !m.is_archived && !m.is_spam)
        .length,
      canSend,
    });
  };
  return { state, handler };
}
