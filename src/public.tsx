import { useState, useEffect, useRef } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Inbox,
  Send,
  Pause,
  Play,
  RotateCcw,
  ArrowLeft,
  Check,
  Menu,
  X,
  Plus,
  Reply,
  MailOpen,
  UsersRound,
  AtSign,
} from "lucide-react";
import { pullup, signin } from "./model";
export function Brand() {
  return (
    <a className="brand" aria-label="Pullup Mail home" href="/">
      <img height="46" width="46" src="/mark.png" alt="" />
      <strong>
        Pullup <span>Mail</span>
      </strong>
    </a>
  );
}
const sample = [
  [
    "Maya Chen",
    "Can we arrive after 10?",
    "Hey! Our train is running a little late. Will we still be able to get in around 10:30?",
    "MC",
    "21:14",
  ],
  [
    "Jordan Ellis",
    "Guest list for Friday",
    "Could you confirm the names on our guest list for Friday night?",
    "JE",
    "20:42",
  ],
  [
    "Aisha Khan",
    "Booking a table for six",
    "Do you have space for six by the stage on Saturday?",
    "AK",
    "18:05",
  ],
];
function Demo() {
  const [index, open] = useState<number | null>(null),
    [sender, role] = useState(false),
    [sent, folder] = useState(false);
  const [running, play] = useState(
    !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [draft, write] = useState(""),
    [answers, set] = useState<{ id: number; answer: string }[]>([]);
  const step = useRef(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      switch (++step.current) {
        case 1:
          open(0);
          break;
        case 2:
          role(true);
          break;
        case 3:
          write("Of course! Last entry is at 11. See you soon.");
          break;
        case 4:
          set([
            { id: 0, answer: "Of course! Last entry is at 11. See you soon." },
          ]);
          write("");
          folder(true);
          open(null);
          play(false);
          break;
      }
    }, 3500);
    return () => clearInterval(timer);
  }, [running]);
  function reset(auto: boolean) {
    step.current = 0;
    play(auto);
    open(null);
    role(false);
    write("");
    folder(false);
    set([]);
  }
  function manual() {
    play(false);
    step.current = 4;
  }
  const current = sample[index ?? 0];
  const rows = sent ? answers : sample.map((_, id) => ({ id, answer: "" }));
  return (
    <section
      className="demo"
      aria-label="Nights sample inbox"
      id="demo"
      tabIndex={-1}
    >
      <div className="demo-frame">
        <div className="demo-head">
          <div className="cluster">
            <span className="night-mark" aria-hidden="true">
              N
            </span>
            <div>
              <b>Nights</b>
              <small>nights@pullup.my</small>
            </div>
          </div>
          <div className="mode" aria-label="Sample access">
            {["Viewer", "Sender"].map((v, i) => (
              <button
                key={v}
                aria-pressed={sender === !!i}
                onClick={() => {
                  manual();
                  role(!!i);
                }}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <div className="demo-nav">
          {["Inbox", "Sent"].map((v, i) => (
            <button
              key={v}
              aria-pressed={sent === !!i}
              onClick={() => {
                manual();
                open(null);
                folder(!!i);
                write("");
              }}
            >
              {i ? <Send /> : <Inbox />}
              {v} <span>{i ? answers.length : 3}</span>
            </button>
          ))}
        </div>
        {index === null ? (
          <div className="sample-list appear" key={String(sent)}>
            {!rows.length && <p>Send a sample reply to see it here.</p>}
            {rows.map(({ id, answer }, i) => (
              <button
                key={i}
                onClick={() => {
                  manual();
                  open(id);
                }}
              >
                <span className={"avatar c" + id}>{sample[id][3]}</span>
                <span className="sample-copy">
                  <span className="split">
                    <b>{sent ? "To " + sample[id][0] : sample[id][0]}</b>
                    <small>{sent ? "Now" : sample[id][4]}</small>
                  </span>
                  <strong>
                    {answer ? "Re: " : ""}
                    {sample[id][1]}
                  </strong>
                  <span>{answer || sample[id][2]}</span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="demo-detail appear">
            <button
              className="link"
              onClick={() => {
                manual();
                open(null);
                write("");
              }}
            >
              <ArrowLeft />
              {current[0]}
            </button>
            <h3>{current[1]}</h3>
            <p>{current[2]}</p>
            {answers
              .filter((a) => a.id === index)
              .map((a, i) => (
                <p className="answer" key={i}>
                  <Check /> {a.answer}
                </p>
              ))}
            {sender ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  manual();
                  if (draft.trim()) {
                    set([{ id: index, answer: draft.trim() }, ...answers]);
                    write("");
                    folder(true);
                    open(null);
                  }
                }}
              >
                <input
                  aria-label="Sample reply"
                  placeholder="Write a reply…"
                  value={draft}
                  onFocus={manual}
                  onChange={(e) => write(e.target.value)}
                  maxLength={500}
                />
                <button className="bright" disabled={!draft.trim()}>
                  <Send /> Send
                </button>
              </form>
            ) : (
              <button
                className="link"
                onClick={() => {
                  manual();
                  role(true);
                }}
              >
                <Reply /> Switch to Sender to reply
              </button>
            )}
          </div>
        )}
      </div>
      <div className="demo-controls split">
        <span>
          <i /> Interactive sample
        </span>
        <div className="cluster">
          <button
            onClick={() => (step.current >= 4 ? reset(true) : play(!running))}
            aria-label={running ? "Pause demo" : "Play demo"}
          >
            {running ? <Pause /> : <Play />}
            {running ? "Pause" : "Play"}
          </button>
          <button onClick={() => reset(true)} aria-label="Replay demo">
            <RotateCcw /> Replay
          </button>
        </div>
      </div>
    </section>
  );
}
const faq = [
  [
    "Who can read and reply?",
    "The owner chooses access for each member. Viewers can read without changing anything. Senders can also reply, mark read, archive and move messages to Spam.",
  ],
  [
    "How do I handle spam?",
    "Move a suspicious incoming message to Spam. Only that message moves. You can restore it to Inbox at any time.",
  ],
  [
    "Can I switch workspaces?",
    "Use the workspace switcher in Mail. Each workspace has its own addresses, permissions and conversations.",
  ],
  [
    "What happens to existing inboxes?",
    "Your existing @pullup.my addresses and history stay in place. Manage paid private addresses, recovery and billing in the Pullup dashboard.",
  ],
  [
    "Do I need another password?",
    "No. Use your own Pullup Identity. Signing out of Mail signs you out of Pullup on this browser.",
  ],
];
export function Landing({
  slug,
  problem,
  retry,
}: {
  slug?: string;
  problem?: string;
  retry?: () => void;
}) {
  const [menu, toggle] = useState(false);
  return (
    <div className="public">
      <header className="mast">
        <div className="shell split">
          <Brand />
          <nav className={menu ? "visible" : ""} onClick={() => toggle(false)}>
            <a href="#how">How it works</a>
            <a href="#permissions">Permissions</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="cluster">
            <a className="pill" href={signin(slug)}>
              Sign in <ArrowUpRight />
            </a>
            <button
              className="mobileNav icon"
              aria-expanded={menu}
              aria-label="Navigation"
              onClick={() => toggle(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        {problem && (
          <div className="alert" role="alert">
            {problem} {retry && <button onClick={retry}>Retry</button>}
          </div>
        )}
        <section className="hero">
          <div className="copy">
            <div className="eyebrow">
              <span /> Workspace mail
            </div>
            <h1>
              One inbox for <br />
              the whole <em>crew.</em>
            </h1>
            <p>
              Keep guest questions, booking requests and team replies together.
              Choose who can read and who can send.
            </p>
            <div className="actions">
              <a className="pill bright" href={signin(slug)}>
                Sign in with Pullup Identity <ArrowRight />
              </a>
              <a
                className="pill"
                href="#demo"
                onClick={() =>
                  document
                    .querySelector<HTMLButtonElement>(".sample-list button")
                    ?.focus({ preventScroll: true })
                }
              >
                Try the inbox
              </a>
            </div>
          </div>
          <div className="scene">
            <svg
              viewBox="0 0 900 700"
              className="waves"
              fill="none"
              aria-hidden="true"
            >
              {Array.from({ length: 42 }, (_, i) => (
                <path
                  key={i}
                  opacity={0.07 + i * 0.006}
                  d={
                    "M10 " +
                    (470 + i * 4) +
                    " C240 " +
                    (680 - i * 9) +
                    " 570 " +
                    (-110 + i * 17) +
                    " 820 " +
                    (105 + i * 8) +
                    " S750 " +
                    (595 + i) +
                    " 520 " +
                    (607 - i * 3) +
                    " S160 " +
                    (490 + i * 6) +
                    " 10 " +
                    (470 + i * 4) +
                    "Z"
                  }
                />
              ))}
            </svg>
            <Demo />
          </div>
        </section>
        <section id="how" className="block">
          <div className="eyebrow">
            <span /> How it works
          </div>
          <h2>
            From first question
            <br />
            to final reply.
          </h2>
          <div className="steps">
            {[
              [
                AtSign,
                "Connect a workspace",
                "Sign in with Pullup Identity and choose your workspace. Use an existing address or set up a shared one.",
              ],
              [
                UsersRound,
                "Choose who has access",
                "Give the door crew a way to check guest details and let bookings staff answer from the venue address.",
              ],
              [
                MailOpen,
                "Reply together",
                "Read earlier replies in the same conversation. Archive it when the guest has everything they need.",
              ],
            ].map(([Icon, title, copy]) => {
              const I = Icon as typeof AtSign;
              return (
                <div key={String(title)}>
                  <I />
                  <h3>{String(title)}</h3>
                  <p>{String(copy)}</p>
                </div>
              );
            })}
          </div>
        </section>
        <section id="permissions" className="block columns">
          <div>
            <div className="eyebrow">
              <span /> Permissions
            </div>
            <h2>
              One address.
              <br />
              Your rules.
            </h2>
            <p>
              Premium+ and higher plans include one shared @pullup.my inbox per
              workspace. Optional paid private addresses are visible only to the
              assigned member, even when the owner pays.
            </p>
            <a className="link" href={pullup + "/pricing"}>
              Explore plans <ArrowUpRight />
            </a>
          </div>
          <table>
            <thead>
              <tr>
                <th>Shared inbox</th>
                <th>Read</th>
                <th>Send</th>
                <th>Manage</th>
              </tr>
            </thead>
            <tbody>
              {["None", "Viewer", "Sender", "Owner"].map((v, i) => (
                <tr key={v}>
                  <th scope="row">{v}</th>
                  {[1, 2, 3].map((n) => (
                    <td key={n}>{n <= i ? <Check aria-label="Yes" /> : "–"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section id="faq" className="block columns">
          <div>
            <div className="eyebrow">
              <span /> FAQ
            </div>
            <h2>Good to know.</h2>
          </div>
          <div>
            {faq.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <Plus />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className="shell split">
        <Brand />
        <nav>
          {[
            ["Pullup apps", "/apps?from=mail"],
            ["Discover", "/discovery"],
            ["Pricing", "/pricing"],
            ["My tickets", "/my-tickets"],
            ["Help", "/resources"],
            ["Privacy", "/legal/privacy"],
            ["Terms", "/legal/terms"],
          ].map(([name, path]) => (
            <a key={path} href={pullup + path}>
              {name}
            </a>
          ))}
        </nav>
        <div className="mail-operator">
          <a href={pullup + "/legal"}>PULLUP TECHNOLOGIES LTD</a>
          <p>Registered in England and Wales · Company number 17650886</p>
          <p>
            Registered office · 275 New North Road, Islington #1128, London, N1
            7AA, United Kingdom
          </p>
        </div>
      </footer>
    </div>
  );
}
