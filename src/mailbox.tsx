import {
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type FormEvent,
} from "react";
import {
  Archive,
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  FilePenLine,
  Inbox,
  Mail,
  MailOpen,
  Menu,
  Minus,
  PenLine,
  RefreshCw,
  Reply,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  Trash2,
  Undo2,
  X,
  Paperclip,
} from "lucide-react";
import {
  Failure,
  initials,
  manage,
  mergeRows,
  request,
  shortDate,
  type Box,
  type Settings,
  type Listing,
  type Thread,
  type Draft,
  type Message,
  type History,
} from "./model";
const offlineNotice = "You’re offline. Reconnect to refresh Mail.";
const folders = {
  Inbox,
  Unread: Mail,
  Sent: Send,
  Drafts: FilePenLine,
  Archive,
  Spam: ShieldAlert,
};
type Folder = keyof typeof folders;
type Panel = "folders" | "list" | "reader" | "compose";
type Notice = { text: string; undo?: () => void };
type Props = {
  box: Box;
  slug: string;
  settings: Settings;
  changed: (value: string) => void;
  dirty: MutableRefObject<boolean>;
  rev: number;
  revoked: (e: Failure) => void;
  refresh: () => void;
};
const description: Record<Folder, string> = {
  Inbox: "Incoming messages will appear here.",
  Unread: "You’re all caught up.",
  Sent: "Messages sent from this address will appear here.",
  Drafts: "Minimized replies and messages stay in this tab only.",
  Archive: "Archived conversations will appear here.",
  Spam: "Incoming messages marked as spam will appear here.",
};
const now = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const replace = (items: Draft[], d: Draft) => [
  d,
  ...items.filter((a) => a.key !== d.key),
];
const newKey = "compose";
export function Mailbox({
  box,
  slug,
  settings,
  changed,
  dirty,
  rev,
  revoked,
  refresh,
}: Props) {
  const [folder, setFolder] = useState<Folder>("Inbox"),
    [panel, panelTo] = useState<Panel>("list");
  const [text, search] = useState(""),
    [query, filter] = useState("");
  const [rows, list] = useState<Thread[]>([]),
    [total, count] = useState(0),
    [more, cursor] = useState<string | null>(null);
  const [current, select] = useState<Thread>(),
    [messages, read] = useState<Message[]>([]),
    [older, before] = useState<string | null>(null);
  const [pending, loading] = useState(true),
    [reading, fetching] = useState(false),
    [problem, fail] = useState(""),
    [historyIssue, historyFail] = useState("");
  const [drafts, save] = useState<Draft[]>([]),
    [editing, edit] = useState(""),
    [sending, send] = useState(false),
    [issue, warn] = useState("");
  const [notice, notify] = useState<Notice>(),
    [version, reload] = useState(0);
  const submit = useRef(false),
    mutation = useRef(false),
    live = useRef(true);
  const requests = useRef<{ list?: AbortController; reader?: AbortController }>(
    {},
  );
  const editor = useRef<HTMLFormElement>(null);
  const trigger = useRef<HTMLElement | null>(null),
    to = useRef<HTMLInputElement>(null),
    body = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null),
    readingPane = useRef<HTMLDivElement>(null);
  const last = useRef<Panel>("list"),
    folderButton = useRef<HTMLButtonElement>(null);
  const base = "host/inbox",
    scope = new URLSearchParams({
      workspace: slug,
      mailboxId: box.id,
    }).toString();
  const draft = drafts.find((d) => d.key === editing),
    spam = folder === "Spam";
  const showingDrafts = folder === "Drafts";
  const [writable, allow] = useState(box.canSend);
  const canSend = writable && box.canSend;
  const short = () => matchMedia("(max-width: 700px)").matches;
  const mobile = () => matchMedia("(max-width: 980px)").matches;
  function resetReader() {
    requests.current.reader?.abort();
    select(undefined);
    read([]);
    before(null);
    historyFail("");
    fetching(false);
  }
  function navigate(next: Panel) {
    if ((short() || (next === "folders" && mobile())) && next !== panel)
      history.pushState({ panel: next, scope: box.id }, "", "");
    panelTo(next);
  }
  function returnTo(next: Panel) {
    if (history.state?.scope === box.id && history.state.panel === panel)
      history.back();
    else panelTo(next);
  }
  useEffect(() => {
    live.current = true;
    dirty.current = false;
    history.replaceState({ panel: "list", scope: box.id }, "", "");
    function pop(e: PopStateEvent) {
      const next = e.state?.scope === box.id ? e.state.panel : "list";
      if (next !== "compose") edit("");
      panelTo(next === "compose" ? last.current : next || "list");
      if (next === "list")
        requestAnimationFrame(() =>
          listRef.current
            ?.querySelector<HTMLElement>('[aria-current="true"]')
            ?.focus({ preventScroll: true }),
        );
    }
    window.addEventListener("popstate", pop);
    return () => {
      live.current = false;
      requests.current.list?.abort();
      requests.current.reader?.abort();
      window.removeEventListener("popstate", pop);
    };
  }, [box.id, dirty]);
  useEffect(() => {
    dirty.current = drafts.length > 0;
  }, [drafts, dirty]);
  useEffect(() => {
    const timer = setTimeout(() => filter(text.trim()), 260);
    return () => clearTimeout(timer);
  }, [text]);
  function handle(e: unknown, report: (message: string) => void) {
    const err = e as Failure;
    if (!live.current) return;
    if ([401, 403, 404].includes(err.status)) revoked(err);
    else report(err.message);
  }
  function openFolder(next: Folder) {
    if (submit.current) return;
    requests.current.list?.abort();
    list([]);
    cursor(null);
    search("");
    filter("");
    setFolder(next);
    resetReader();
    fail("");
    reload((n) => n + 1);
    if (panel === "folders") returnTo("list");
    else panelTo("list");
    if (listRef.current) listRef.current.scrollTop = 0;
  }
  function start(kind: "list" | "reader") {
    requests.current[kind]?.abort();
    const controller = new AbortController();
    requests.current[kind] = controller;
    return controller.signal;
  }
  async function load(next?: string) {
    const signal = start("list");
    fail("");
    if (showingDrafts) {
      loading(false);
      return;
    }
    loading(true);
    const params = new URLSearchParams(scope);
    if (folder === "Archive") params.set("archived", "true");
    else params.set("folder", folder.toLowerCase());
    if (query) params.set("search", query);
    if (next) params.set("cursor", next);
    try {
      const data = await request<Listing>(base + "?" + params, signal);
      if (signal.aborted) return;
      if (!data.canSend && box.canSend) {
        allow(false);
        save([]);
        edit("");
        dirty.current = false;
        panelTo("list");
        refresh();
        return;
      }
      allow(data.canSend);
      list((old) => (next ? mergeRows(old, data.threads) : data.threads));
      count(data.unreadCount);
      cursor(data.nextCursor);
    } catch (e) {
      if (!signal.aborted) handle(e, fail);
    } finally {
      if (!signal.aborted) loading(false);
    }
  }
  useEffect(() => {
    void load();
    return () => requests.current.list?.abort();
  }, [query, folder, rev, version]);
  async function historyFor(t: Thread, previous?: string) {
    const signal = start("reader");
    fetching(true);
    historyFail("");
    const params = new URLSearchParams(scope);
    params.set("thread", t.threadKey);
    if (previous) params.set("cursor", previous);
    if (spam) params.set("folder", "spam");
    try {
      const data = await request<History>(base + "/history?" + params, signal);
      if (signal.aborted) return;
      const pane = readingPane.current,
        oldHeight = pane?.scrollHeight || 0;
      read((old) =>
        previous
          ? Array.from(
              new Map(
                [...data.messages, ...old].map((m) => [m.id, m]),
              ).values(),
            )
          : data.messages,
      );
      before(data.nextCursor);
      if (!data.messages.length && !previous)
        historyFail("No messages remain in this view.");
      if (!previous && pane && data.messages.length > 1)
        requestAnimationFrame(() => {
          if (!signal.aborted && pane.scrollTop === 0) {
            const latest = pane.querySelector<HTMLElement>(
              "article:last-of-type",
            );
            if (latest && pane.scrollHeight > pane.clientHeight)
              pane.scrollTop =
                latest.getBoundingClientRect().top -
                pane.getBoundingClientRect().top -
                12;
          }
        });
      if (previous && pane)
        requestAnimationFrame(() => {
          pane.scrollTop += pane.scrollHeight - oldHeight;
        });
    } catch (e) {
      if (!signal.aborted) handle(e, historyFail);
    } finally {
      if (!signal.aborted) fetching(false);
    }
  }
  useEffect(() => {
    if (current) void historyFor(current);
    return () => requests.current.reader?.abort();
  }, [current, rev]);
  function open(t: Thread) {
    resetReader();
    select(t);
    navigate("reader");
    requestAnimationFrame(() => {
      readingPane.current?.focus();
      if (readingPane.current) readingPane.current.scrollTop = 0;
    });
  }
  async function change(
    target: { id: string } | { threadKey: string },
    patch: Record<string, boolean>,
    label: string,
    undo?: Record<string, boolean>,
  ) {
    if (!canSend || mutation.current) return;
    mutation.current = true;
    notify(undefined);
    try {
      await request(base + "?" + scope, undefined, "PATCH", {
        ...target,
        ...patch,
      });
      if (!live.current) return;
      if ("is_read" in patch) {
        read((old) =>
          old.map((m) =>
            m.direction === "inbound" ? { ...m, is_read: patch.is_read } : m,
          ),
        );
        list((old) =>
          old.map((t) =>
            t.threadKey === current?.threadKey
              ? { ...t, unread: patch.is_read ? 0 : 1 }
              : t,
          ),
        );
      } else {
        resetReader();
        if (short()) returnTo("list");
        else panelTo("list");
      }
      reload((n) => n + 1);
      notify({
        text: label,
        undo: undo
          ? () => void change(target, undo, "Change undone")
          : undefined,
      });
    } catch (e) {
      handle(e, (text) => notify({ text }));
    } finally {
      mutation.current = false;
    }
  }
  function compose(reply?: Message, existing?: Draft) {
    if (!canSend || submit.current) return;
    trigger.current = document.activeElement as HTMLElement;
    last.current = panel === "reader" ? "reader" : "list";
    const key = reply ? current!.threadKey : newKey;
    const d = existing ||
      drafts.find((d) => d.key === key) || {
        key,
        to: reply ? current!.threadKey : "",
        subject: reply
          ? ("Re: " + reply.subject.replace(/^re:\s*/i, "")).slice(0, 200)
          : "",
        body: "",
        inReplyToId: reply?.id,
        context: reply?.body?.slice(0, 190),
      };
    save((old) => replace(old, d));
    edit(d.key);
    warn("");
    navigate("compose");
  }
  useEffect(() => {
    if (!editing || panel !== "compose") return;
    const viewport = window.visualViewport;
    const resize = () => {
      if (!viewport || !editor.current) return;
      const dialog = editor.current.closest("dialog")!;
      if (short()) {
        dialog.style.height = viewport.height + "px";
        dialog.style.top = viewport.offsetTop + "px";
      } else {
        dialog.style.removeProperty("height");
        dialog.style.removeProperty("top");
      }
    };
    resize();
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    const field = draft?.inReplyToId ? body.current : to.current;
    field?.focus();
    return () => {
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
    };
  }, [editing, panel]);
  function closeEditor(discard = false) {
    if (discard) save((old) => old.filter((d) => d.key !== editing));
    edit("");
    returnTo(last.current);
    requestAnimationFrame(() =>
      trigger.current?.isConnected
        ? trigger.current.focus()
        : folderButton.current?.focus(),
    );
  }
  function changeDraft(changes: Partial<Draft>) {
    if (!draft) return;
    save((old) => replace(old, { ...draft, ...changes }));
    warn("");
  }
  async function deliver(e: FormEvent) {
    e.preventDefault();
    if (!draft || submit.current || !canSend) return;
    if (!draft.body.trim() || !draft.subject.trim()) {
      warn("Enter a subject and a message.");
      return;
    }
    if (
      draft.uncertain &&
      !confirm("Have you checked Sent? Retrying could send a duplicate.")
    )
      return;
    submit.current = true;
    send(true);
    warn("");
    try {
      const result = await request<{ status: string; warning?: string }>(
        base + "/send",
        undefined,
        "POST",
        {
          workspace: slug,
          mailboxId: box.id,
          to: draft.to.trim(),
          subject: draft.subject.trim(),
          body: draft.body,
          inReplyToId: draft.inReplyToId,
        },
      );
      if (!live.current) return;
      if (result.status !== "sent")
        throw new Failure(502, "Unknown delivery status");
      save((old) => old.filter((d) => d.key !== draft.key));
      edit("");
      resetReader();
      panelTo("list");
      history.replaceState({ scope: box.id, panel: "list" }, "", "");
      setFolder("Sent");
      search("");
      filter("");
      list([]);
      cursor(null);
      reload((n) => n + 1);
      notify({ text: result.warning || "Message sent." });
    } catch (e) {
      if (!live.current) return;
      const err = e as Failure;
      if (err.status === 401) {
        revoked(err);
        return;
      }
      if (err.status === 404) {
        refresh();
        warn(
          "This reply is unavailable. Check the original message and your mailbox access.",
        );
        return;
      }
      if (err.status === 403) {
        refresh();
        warn("Sending is restricted. Check your account or mailbox access.");
        return;
      }
      if (!err.status || err.status >= 500 || err.status === 408) {
        save((old) =>
          old.map((d) => (d.key === draft.key ? { ...d, uncertain: true } : d)),
        );
        warn("Delivery uncertain. Check Sent before retrying.");
      } else warn(err.message);
    } finally {
      submit.current = false;
      send(false);
    }
  }
  const unread = messages.some((m) => m.direction === "inbound" && !m.is_read);
  useEffect(() => {
    const offline = () => fail(offlineNotice);
    window.addEventListener("offline", offline);
    return () => window.removeEventListener("offline", offline);
  }, []);
  const visibleDrafts = drafts.filter((d) =>
    [d.to, d.subject, d.body].some((s) =>
      s.toLowerCase().includes(query.toLowerCase()),
    ),
  );
  const composeButton = canSend ? (
    <button className="bright composeBtn" onClick={() => compose()}>
      <PenLine />
      Compose
    </button>
  ) : (
    <small className="readonly">Viewer · Read only</small>
  );
  return (
    <main
      className={"mail panel-" + panel}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          if (draft && !sending) closeEditor();
          else if (panel === "reader" || panel === "folders") returnTo("list");
        }
      }}
    >
      <aside className="rail">
        <div className="split railTitle">
          <strong>Mailboxes</strong>
          <button
            aria-label="Back to messages"
            className="icon collapse"
            onClick={() => returnTo("list")}
          >
            <X />
          </button>
        </div>
        <label className="address">
          From
          <select
            aria-label="Mailbox address"
            value={box.id}
            onChange={(e) => changed(e.target.value)}
          >
            {settings.mailboxes.map((b) => (
              <option key={b.id} value={b.id}>
                {b.address}
              </option>
            ))}
          </select>
        </label>
        {composeButton}
        <nav aria-label="Mail folders">
          {(Object.keys(folders) as Folder[]).map((f) => {
            const Icon = folders[f];
            return (
              <button
                key={f}
                ref={f === "Inbox" ? folderButton : null}
                aria-current={folder === f}
                onClick={() => openFolder(f)}
              >
                <Icon />
                {f}
                {(f === "Unread" || f === "Inbox") && total > 0 ? (
                  <small>{total}</small>
                ) : f === "Drafts" && drafts.length ? (
                  <small>{drafts.length}</small>
                ) : null}
              </button>
            );
          })}
        </nav>
        <div className="railEnd">
          {settings.owner && (
            <button onClick={() => changed("settings")}>
              <Settings2 />
              Mail settings
            </button>
          )}
          <a href={manage(slug)}>
            Open in Pullup <ArrowUpRight />
          </a>
        </div>
      </aside>
      <section className="list">
        <div className="listHead">
          <div className="split">
            <button
              className="icon collapse"
              aria-label="Open folders"
              onClick={() => navigate("folders")}
            >
              <Menu />
            </button>
            <h1>{folder}</h1>
            <button
              className="icon"
              aria-label="Refresh"
              onClick={() =>
                navigator.onLine ? refresh() : fail(offlineNotice)
              }
            >
              <RefreshCw className={pending ? "spin" : ""} />
            </button>
          </div>
          <div className="compactFrom">
            <small>From {box.address}</small>
            {composeButton}
          </div>
          <label className="search">
            <Search />
            <input
              aria-label="Search messages"
              value={text}
              placeholder="Search mail"
              maxLength={100}
              onChange={(e) => {
                search(e.target.value);
                resetReader();
                panelTo("list");
              }}
            />
            {text && (
              <button
                className="icon"
                aria-label="Clear search"
                onClick={() => {
                  search("");
                  filter("");
                }}
              >
                <X />
              </button>
            )}
          </label>
        </div>
        <div
          className="scroll"
          ref={listRef}
          aria-label="Conversations"
          onKeyDown={(e) => {
            if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
            const matches = Array.from(
              e.currentTarget.querySelectorAll<HTMLButtonElement>(".row"),
            );
            const pos = matches.indexOf(e.target as HTMLButtonElement);
            if (pos >= 0) {
              e.preventDefault();
              matches[pos + (e.key === "ArrowUp" ? -1 : 1)]?.focus();
            }
          }}
        >
          {problem && (
            <div className="alert" role="alert">
              {problem}
              <button onClick={() => load()}>Retry</button>
            </div>
          )}
          {showingDrafts ? (
            <>
              <small className="tabnote">This tab only</small>
              {visibleDrafts.map((d) => (
                <button
                  className="row"
                  key={d.key}
                  onClick={() => compose(undefined, d)}
                >
                  <FilePenLine />
                  <span>
                    <b>{d.to || "New message"}</b>
                    <strong>{d.subject || "No subject"}</strong>
                    <small>
                      {d.uncertain ? "Check Sent before retrying" : d.body}
                    </small>
                  </span>
                </button>
              ))}
            </>
          ) : (
            rows.map((t) => {
              const m = t.messages.at(-1)!,
                name =
                  folder === "Sent"
                    ? "To " + m.to_address
                    : t.counterpartyName || t.threadKey;
              return (
                <button
                  className={"row " + (t.unread ? "new" : "")}
                  key={t.threadKey}
                  aria-current={current?.threadKey === t.threadKey}
                  onClick={() => open(t)}
                >
                  <span
                    className={"avatar c" + (t.threadKey.charCodeAt(0) % 4)}
                  >
                    {initials(name.replace(/^To /, ""))}
                  </span>
                  <span className="rowtext">
                    <span className="split">
                      <b>{name}</b>
                      <time dateTime={t.lastAt}>{shortDate(t.lastAt)}</time>
                    </span>
                    <strong>{t.subject || "No subject"}</strong>
                    <small>{m.preview || "Open message"}</small>
                  </span>
                  {t.unread > 0 && <i aria-label="Unread" />}
                </button>
              );
            })
          )}
          {pending ? (
            <p role="status" className="empty">
              Loading {folder}…
            </p>
          ) : !problem && !(showingDrafts ? visibleDrafts : rows).length ? (
            <p role="status" className="empty">
              {query
                ? "No matches. Try another name or phrase."
                : description[folder]}
            </p>
          ) : null}
          {!showingDrafts && more && (
            <button
              disabled={pending}
              className="link more"
              onClick={() => load(more)}
            >
              Load more <ChevronRight />
            </button>
          )}
        </div>
      </section>
      <section className="reader" aria-label="Reading pane">
        {current ? (
          <>
            <div className="toolbar">
              <button
                className="icon phone"
                aria-label="Back to list"
                onClick={() => returnTo("list")}
              >
                <ArrowLeft />
              </button>
              <span>
                {spam
                  ? "Spam"
                  : canSend
                    ? "Conversation"
                    : "Viewer · Read only"}
              </span>
              {canSend && !spam && messages.length > 0 && (
                <>
                  {messages.some((m) => m.direction === "inbound") && (
                    <button
                      className="icon"
                      aria-label={unread ? "Mark read" : "Mark unread"}
                      title={unread ? "Mark read" : "Mark unread"}
                      onClick={() =>
                        change(
                          { threadKey: current.threadKey },
                          { is_read: unread },
                          unread ? "Marked read" : "Marked unread",
                          { is_read: !unread },
                        )
                      }
                    >
                      {unread ? <MailOpen /> : <Mail />}
                    </button>
                  )}
                  <button
                    className="icon"
                    aria-label={folder === "Archive" ? "Restore" : "Archive"}
                    title={folder === "Archive" ? "Restore" : "Archive"}
                    onClick={() =>
                      change(
                        { threadKey: current.threadKey },
                        { is_archived: folder !== "Archive" },
                        folder === "Archive" ? "Restored" : "Archived",
                        { is_archived: folder === "Archive" },
                      )
                    }
                  >
                    {folder === "Archive" ? <Undo2 /> : <Archive />}
                  </button>
                  <button
                    className="pill bright"
                    onClick={() => compose(messages.at(-1))}
                  >
                    <Reply />
                    Reply
                  </button>
                </>
              )}
            </div>
            <div className="scroll thread" tabIndex={0} ref={readingPane}>
              <h2>{current.subject || "No subject"}</h2>
              {older && (
                <button
                  className="link"
                  disabled={reading}
                  onClick={() => historyFor(current, older)}
                >
                  Load older messages
                </button>
              )}
              {reading && <p role="status">Loading conversation…</p>}
              {historyIssue && (
                <p role="alert">
                  {historyIssue}{" "}
                  <button className="link" onClick={() => historyFor(current)}>
                    Retry
                  </button>
                </p>
              )}
              {messages.map((m) => (
                <article key={m.id} className="message">
                  <div className="cluster">
                    <span
                      className={
                        "avatar " +
                        (m.direction === "outbound"
                          ? "c3"
                          : "c" + (current.threadKey.charCodeAt(0) % 4))
                      }
                    >
                      {initials(m.from_name || m.from_address)}
                    </span>
                    <div>
                      <b>{m.from_name || m.from_address}</b>
                      {m.direction === "outbound" && (
                        <span className="sentTag">Sent</span>
                      )}
                      <small>
                        {m.from_address} → {m.to_address}
                      </small>
                    </div>
                  </div>
                  <div className="split">
                    <time dateTime={m.received_at}>{now(m.received_at)}</time>
                    {canSend && m.direction === "inbound" && (
                      <button
                        className="link"
                        onClick={() =>
                          change(
                            { id: m.id },
                            { is_spam: !spam },
                            spam ? "Restored to Inbox" : "Moved to Spam",
                            { is_spam: spam },
                          )
                        }
                      >
                        {spam ? <Undo2 /> : <ShieldAlert />}
                        {spam ? "Restore to Inbox" : "Move to Spam"}
                      </button>
                    )}
                  </div>
                  {m.subject !== current.subject && <h3>{m.subject}</h3>}
                  <p dir="auto">{m.body || "No readable message text."}</p>
                  {!!m.attachmentCount && (
                    <small>
                      <Paperclip /> {m.attachmentCount} attachment(s) · Metadata
                      only. Downloads aren’t available.
                    </small>
                  )}
                </article>
              ))}
            </div>
          </>
        ) : (
          <div className="blank">
            <MailOpen />
            <h2>Choose a conversation</h2>
            <p>Read mail from {box.address}</p>
          </div>
        )}
      </section>
      {notice && (
        <div className="toast" role="status">
          {notice.text}
          {notice.undo && <button onClick={notice.undo}>Undo</button>}
          <button
            className="icon"
            aria-label="Dismiss"
            onClick={() => notify(undefined)}
          >
            <X />
          </button>
        </div>
      )}
      {draft && canSend && (
        <dialog
          aria-label="Compose message"
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={(e) => {
            e.preventDefault();
            if (!sending) closeEditor();
          }}
        >
          <form ref={editor} className="editor" onSubmit={deliver}>
            <div className="split">
              <b>{draft.inReplyToId ? "Reply" : "New message"}</b>
              <small>This tab only</small>
              <button
                type="button"
                className="icon"
                disabled={sending}
                aria-label="Minimize"
                onClick={() => closeEditor()}
              >
                <Minus />
              </button>
            </div>
            <label>
              From <strong>{box.address}</strong>
            </label>
            <label>
              To
              <input
                ref={to}
                type="email"
                required
                maxLength={254}
                readOnly={!!draft.inReplyToId || sending}
                value={draft.to}
                onChange={(e) => changeDraft({ to: e.target.value })}
              />
            </label>
            <label>
              Subject
              <input
                required
                maxLength={200}
                readOnly={sending}
                value={draft.subject}
                onChange={(e) => changeDraft({ subject: e.target.value })}
              />
            </label>
            {draft.context && <blockquote>{draft.context}</blockquote>}
            <textarea
              ref={body}
              aria-label="Message"
              required
              maxLength={30000}
              placeholder="Write a message…"
              readOnly={sending}
              value={draft.body}
              onChange={(e) => changeDraft({ body: e.target.value })}
            />
            {issue && (
              <div role="alert" className="alert">
                {issue}
              </div>
            )}
            <div className="split">
              <button
                type="button"
                className="icon"
                aria-label="Discard draft"
                disabled={sending}
                onClick={() => {
                  if (confirm("Discard this draft?")) closeEditor(true);
                }}
              >
                <Trash2 />
              </button>
              <small>{draft.body.length.toLocaleString()} / 30,000</small>
              <button className="pill bright" disabled={sending}>
                <Send />
                {sending ? "Sending…" : draft.uncertain ? "Retry send" : "Send"}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </main>
  );
}
