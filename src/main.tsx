import { createRoot } from "react-dom/client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  LogOut,
  Search,
  Settings2,
  UsersRound,
  ArrowUpRight,
} from "lucide-react";
import { Landing, Brand } from "./public";
import { Mailbox } from "./mailbox";
import {
  manage,
  request,
  Failure,
  pullup,
  workspacesURL,
  signin,
  initials,
  type Directory,
  type Settings,
  type User,
  type Workspace,
} from "./model";
import "./style.css";
import "./inbox.css";

const query = new URLSearchParams(location.search);
const slug = query.get("workspace") ?? undefined;
const invalid =
  slug !== undefined &&
  (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(slug) ||
    query.getAll("workspace").length !== 1);
const channel =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("pullup-mail")
    : null;
export function Top({
  user,
  logout,
  workspace,
}: {
  user: User;
  logout: () => void;
  workspace?: string;
}) {
  const [show, set] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!show) return;
    const close = (e: Event) => {
      if (!ref.current?.parentElement?.contains(e.target as Node)) set(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        set(false);
        ref.current?.focus();
      }
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", key);
    };
  }, [show]);
  return (
    <header className="top split">
      <Brand />
      <a className="work-link" href="/?choose=1" aria-label="Switch workspace">
        {workspace || "Workspaces"}
        <ChevronDown />
      </a>
      <a href={workspacesURL} className="backsite">
        Back to Pullup <ArrowUpRight />
      </a>
      <div className="account">
        <button
          aria-label="Account menu"
          aria-expanded={show}
          ref={ref}
          onClick={() => set(!show)}
        >
          <span className="avatar">{initials(user.name)}</span>
        </button>
        {show && (
          <div className="popover appear">
            <b>{user.name}</b>
            <a href={workspacesURL}>
              Back to Pullup <ArrowUpRight />
            </a>
            <a
              href={pullup + "/apps?from=mail"}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                set(false);
                ref.current?.focus();
              }}
            >
              Pullup apps <ArrowUpRight aria-hidden="true" />
            </a>
            <a href="/about">About Mail</a>
            <button
              onClick={() => {
                set(false);
                ref.current?.focus();
                logout();
              }}
            >
              <LogOut />
              Sign out
            </button>
            <small>
              Signs you out of Pullup across products in this browser.
            </small>
          </div>
        )}
      </div>
    </header>
  );
}
function Picker({ spaces }: { spaces: Workspace[] }) {
  const [filter, set] = useState("");
  const list = spaces.filter(
    (w) =>
      w.name.toLowerCase().includes(filter.toLowerCase()) ||
      w.slug.includes(filter.toLowerCase()),
  );
  return (
    <section className="sheet">
      <UsersRound className="lime" />
      <h1>{spaces.length ? "Choose a workspace" : "No workspaces yet"}</h1>
      {spaces.length ? (
        <>
          <label className="search">
            <Search />
            <input
              type="search"
              aria-label="Search workspaces"
              placeholder="Search workspaces"
              value={filter}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          {list.map((w) => (
            <a
              key={w.slug}
              className="item"
              href={"/?workspace=" + encodeURIComponent(w.slug)}
            >
              <span className="avatar">{initials(w.name)}</span>
              {w.name}
              <ArrowRight />
            </a>
          ))}
          {!list.length && <p role="status">No matching workspace.</p>}
        </>
      ) : (
        <p>Join or create a Pullup workspace to use Mail.</p>
      )}
      <a href={workspacesURL} className="link">
        Open Pullup workspaces <ArrowUpRight />
      </a>
    </section>
  );
}
type Update = (body: Record<string, unknown>, method?: string) => Promise<void>;
function Preferences({
  settings: d,
  update,
  close,
}: {
  settings: Settings;
  update: Update;
  close: () => void;
}) {
  const [q, filter] = useState(""),
    [local, name] = useState(""),
    [forward, set] = useState(d.shared?.forwarding || "");
  const [busy, save] = useState(false),
    [error, fail] = useState(""),
    [done, success] = useState("");
  const lock = useRef(false);
  async function submit(data: Record<string, unknown>, create = false) {
    if (lock.current) return;
    lock.current = true;
    save(true);
    fail("");
    success("");
    try {
      await update(data, create ? "POST" : "PATCH");
      success("Changes saved.");
      if (create) close();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock.current = false;
      save(false);
    }
  }
  return (
    <section className="sheet prefs">
      {d.mailboxes.length > 0 && (
        <button className="link" onClick={close}>
          <ArrowLeft /> Inbox
        </button>
      )}
      <h1>{d.shared ? "Mail settings" : "Create your shared inbox"}</h1>
      <p>{d.workspace} · Included with Premium+</p>
      <fieldset disabled={busy}>
        {d.shared ? (
          <>
            <div className="split">
              <b>{d.shared.address}</b>
              <button
                role="switch"
                aria-checked={d.shared.enabled}
                className="pill"
                onClick={() => submit({ enabled: !d.shared?.enabled })}
              >
                {d.shared.enabled ? (
                  <>
                    <Check /> Enabled
                  </>
                ) : (
                  "Disabled"
                )}
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit({ forwarding: forward });
              }}
            >
              <label>
                Forward incoming mail
                <input
                  type="email"
                  placeholder="External email address"
                  value={forward}
                  maxLength={254}
                  onChange={(e) => set(e.target.value)}
                />
              </label>
              <small>Clear the address and save to stop forwarding.</small>
              <button className="pill bright">Save forwarding</button>
            </form>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit({ kind: "shared", localPart: local }, true);
            }}
          >
            <label>
              Address name
              <input
                required
                minLength={2}
                maxLength={40}
                pattern="[a-z0-9][a-z0-9._\-]{1,39}"
                placeholder="nights"
                value={local}
                onChange={(e) => name(e.target.value.toLowerCase())}
              />
            </label>
            <p aria-live="polite">
              Your address will be{" "}
              <b>
                {local || "name"}@{d.domain}
              </b>
            </p>
            <button className="pill bright">
              Create inbox <ArrowRight />
            </button>
          </form>
        )}
        <h2>Shared access</h2>
        <label className="search">
          <Search />
          <input
            aria-label="Search members"
            type="search"
            placeholder="Search members"
            value={q}
            onChange={(e) => filter(e.target.value)}
          />
        </label>
        {d.members
          .filter((m) =>
            (m.name + " " + (m.username || ""))
              .toLowerCase()
              .includes(q.toLowerCase()),
          )
          .map((m) => (
            <div className="item" key={m.id}>
              <div>
                <b>{m.name}</b>
                <small>
                  {m.role}
                  {m.username ? " · @" + m.username : ""}
                </small>
              </div>
              {m.owner ? (
                <b>Owner</b>
              ) : (
                <select
                  aria-label={"Access for " + m.name}
                  value={m.access}
                  onChange={(e) =>
                    submit({
                      action: "access",
                      profileId: m.id,
                      access: e.target.value,
                    })
                  }
                >
                  <option value="none">None</option>
                  <option value="view">Viewer</option>
                  <option value="reply">Sender</option>
                </select>
              )}
            </div>
          ))}
      </fieldset>
      <div className="saveStatus" role="status">
        {busy ? "Saving…" : error || done}
      </div>
      <h2>Private mailboxes</h2>
      <p>
        Only the assigned member can read a private address. Manage purchases,
        cancellations, recovery and billing in Pullup.
      </p>
      <a className="link" href={manage(slug!)}>
        Manage mailboxes and billing <ArrowUpRight />
      </a>
    </section>
  );
}
function App() {
  const [directory, identify] = useState<Directory>(),
    [settings, configure] = useState<Settings>(),
    [selected, choose] = useState("");
  const [prefs, show] = useState(false),
    [error, fail] = useState(""),
    [guest, out] = useState(false),
    [rev, refresh] = useState(0);
  const [blocked, deny] = useState(false);
  const signingOut = useRef(false);
  const ongoing = useRef<AbortController | null>(null),
    identity = useRef(""),
    active = useRef(""),
    dirty = useRef(false),
    epoch = useRef(0);
  const clear = useCallback((signedOut: boolean, notice = "") => {
    ongoing.current?.abort();
    epoch.current++;
    dirty.current = false;
    active.current = "";
    identity.current = "";
    identify(undefined);
    configure(undefined);
    choose("");
    show(false);
    out(signedOut);
    fail(notice);
    deny(false);
  }, []);
  const revoked = useCallback(
    (e: Failure) => {
      if (e.status === 401) clear(true, "Sign in again to open Mail.");
      else if (e.status === 403 || e.status === 404) {
        clear(false, e.message);
        deny(true);
      }
    },
    [clear],
  );
  const load = useCallback(async () => {
    if (signingOut.current) return;
    const controller = new AbortController();
    ongoing.current?.abort();
    ongoing.current = controller;
    const signal = controller.signal;
    try {
      const dir = await request<Directory>("mail/workspaces", signal);
      if (signal.aborted) return;
      if (identity.current && identity.current !== dir.profile.id) clear(false);
      if (signal.aborted) {
        location.reload();
        return;
      }
      identity.current = dir.profile.id;
      if (!slug && !query.has("choose") && dir.workspaces.length === 1) {
        location.replace(
          "/?workspace=" + encodeURIComponent(dir.workspaces[0].slug),
        );
        return;
      }
      if (slug && !dir.workspaces.some((w) => w.slug === slug)) {
        clear(false, "You no longer have access to this workspace.");
        identify(dir);
        deny(true);
        return;
      }
      const result = slug
        ? await request<Settings>("host/mailboxes?workspace=" + slug, signal)
        : undefined;
      if (signal.aborted) return;
      identify(dir);
      out(false);
      fail("");
      deny(false);
      if (result) {
        const box = result.mailboxes.find((b) => b.id === active.current);
        if (active.current && !box) {
          dirty.current = false;
          active.current = "";
          choose("");
          show(false);
        }
        const id = box?.id || result.mailboxes[0]?.id || "";
        active.current = id;
        choose(id);
        configure(result);
        refresh((n) => n + 1);
      }
    } catch (e) {
      if (signal.aborted) return;
      const err = e as Failure;
      if (err.status === 401 && !identity.current) {
        clear(true);
        return;
      }
      if ([401, 403, 404].includes(err.status)) {
        revoked(err);
        return;
      }
      fail(err.message);
    }
  }, [clear, revoked]);
  useEffect(() => {
    if (invalid) return;
    void load();
    const check = () => {
      if (!document.hidden) void load();
    };
    const signout = () => clear(true, "You signed out of Pullup.");
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const hide = () => {
      document.documentElement.classList.add("hiddenPage");
      clear(false);
    };
    const restore = (e: PageTransitionEvent) => {
      document.documentElement.classList.remove("hiddenPage");
      if (e.persisted) void load();
    };
    const interval = setInterval(check, 45000);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("beforeunload", leave);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    channel?.addEventListener("message", signout);
    return () => {
      clearInterval(interval);
      ongoing.current?.abort();
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("beforeunload", leave);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
      channel?.removeEventListener("message", signout);
    };
  }, [load, clear]);
  async function logout() {
    if (
      !confirm(
        "Sign out of Pullup across products in this browser?" +
          (dirty.current ? " Unsent drafts will be lost." : ""),
      )
    )
      return;
    signingOut.current = true;
    clear(false);
    try {
      await request("auth/logout", undefined, "POST", {});
      channel?.postMessage("logout");
      clear(true);
    } catch (e) {
      if ((e as Failure).status === 401) clear(true);
      else
        clear(
          false,
          "Sign-out could not be confirmed. Sign back in and retry.",
        );
    } finally {
      signingOut.current = false;
    }
  }
  async function update(data: Record<string, unknown>, method = "PATCH") {
    const generation = epoch.current;
    try {
      await request("host/mailboxes", undefined, method, {
        ...data,
        workspace: slug,
      });
      if (epoch.current === generation) await load();
    } catch (e) {
      if (
        epoch.current === generation &&
        [401, 403].includes((e as Failure).status)
      )
        revoked(e as Failure);
      throw e;
    }
  }
  function switchView(next: string) {
    if (
      dirty.current &&
      !confirm("Leave this mailbox and discard drafts stored in this tab?")
    )
      return;
    dirty.current = false;
    if (next === "settings") show(true);
    else {
      active.current = next;
      choose(next);
      show(false);
    }
  }
  if (invalid)
    return (
      <section className="sheet">
        <Brand />
        <p>Invalid workspace link.</p>
        <a className="link" href="/?choose=1">
          Choose a workspace
        </a>
      </section>
    );
  if (guest) return <Landing slug={slug} problem={error} />;
  if (!directory || blocked)
    return (
      <section className="sheet">
        <Brand />
        <p role="status">{error || "Opening Mail…"}</p>
        {error && (
          <div className="actions">
            <button className="pill bright" onClick={load}>
              Retry
            </button>
            <a className="link" href="/?choose=1">
              Choose a workspace
            </a>
            <a href={signin(slug)}>Sign in</a>
          </div>
        )}
      </section>
    );
  const contact = settings?.ownerUsername ? (
    <a
      className="link"
      href={pullup + "/profile/" + encodeURIComponent(settings.ownerUsername)}
    >
      {settings.ownerName}
    </a>
  ) : (
    settings?.ownerName
  );
  const box = settings?.mailboxes.find((b) => b.id === selected);
  return (
    <div className="signed">
      <Top
        user={directory.profile}
        logout={logout}
        workspace={settings?.workspace}
      />
      {error && (
        <div role="alert" className="alert">
          {error} <button onClick={load}>Retry</button>
        </div>
      )}
      {!settings ? (
        <Picker spaces={directory.workspaces} />
      ) : !settings.eligible ? (
        <section className="sheet">
          <h1>{settings.workspace} needs Premium+ for Mail</h1>
          {settings.owner ? (
            <div className="actions">
              <a
                href={pullup + "/dashboard/host/upgrade?workspace=" + slug}
                className="pill bright"
              >
                Explore plans
              </a>
              <a className="link" href={manage(slug!)}>
                Manage billing
              </a>
            </div>
          ) : (
            <p>Contact {contact} to upgrade this workspace.</p>
          )}
        </section>
      ) : settings.owner && (prefs || !box) ? (
        <Preferences
          settings={settings}
          update={update}
          close={() => show(false)}
        />
      ) : box ? (
        <Mailbox
          key={JSON.stringify([
            directory.profile.id,
            slug,
            box.id,
            box.canSend,
          ])}
          box={box}
          slug={slug!}
          settings={settings}
          changed={switchView}
          dirty={dirty}
          rev={rev}
          revoked={revoked}
          refresh={load}
        />
      ) : (
        <section className="sheet">
          <Settings2 className="lime" />
          <h1>Ask your workspace owner for Mail access.</h1>
          <p>
            Contact {contact} to request access in {settings.workspace}.
          </p>
          <a className="link" href="/?choose=1">
            Switch workspaces
          </a>
        </section>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  location.pathname === "/about" ? <Landing /> : <App />,
);
