import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { fixture, id } from "./fixture.ts";
import { gateway } from "../server/gateway.ts";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
test("Mail in Chromium with a synthetic, isolated upstream", async (t) => {
  const tmp = createServer();
  tmp.listen(0, "127.0.0.1");
  await once(tmp, "listening");
  const port = (tmp.address() as AddressInfo).port;
  await new Promise<void>((resolve) => tmp.close(() => resolve()));
  const root = "http://127.0.0.1:" + port;
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || "/usr/bin/chromium",
  });
  t.after(() => browser.close());
  const { state, handler } = fixture();
  const server = gateway(
    { APP_URL: root, PULLUP_API_ORIGIN: "https://app.example.test" },
    "dist/assets",
    handler,
  );
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
  });
  const context = await browser.newContext({
    reducedMotion: "reduce",
    timezoneId: "Europe/London",
  });
  const errors: string[] = [];
  context.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
  await context.route("**/*", (r) => {
    if (
      !r
        .request()
        .url()
        .startsWith(root + "/")
    ) {
      errors.push("Off-site request");
      return r.abort();
    }
    return r.continue();
  });
  context.setDefaultTimeout(4000);
  const page = await context.newPage();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const go = async (slug = "nights") => {
    await page.goto(root + "/?workspace=" + slug);
    await page.locator(".row").first().waitFor();
  };
  const text = (s: string) => page.getByText(s, { exact: false }).first();
  const snap = async (name: string) => {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.CAPTURES) {
      await mkdir(process.env.CAPTURES, { recursive: true });
      await page.screenshot({
        path: process.env.CAPTURES + "/" + name + ".png",
      });
    }
  };
  await t.test(
    "No API writes in demo, role switch, replay, pause, sample Sent, reduced motion",
    async () => {
      await page.goto(root);
      await button("Play demo").waitFor();
      await button("Replay demo").click();
      await button("Pause demo").click();
      await text("Can we arrive after 10?").click();
      await button("Sender").click();
      await page.getByLabel("Sample reply").fill("See you at ten!");
      await button("Send").click();
      await text("See you at ten!").waitFor();
      assert.equal(state.writes, 0);
    },
  );
  await context.addCookies([
    { name: "pullup_session", value: id(1), url: root, httpOnly: true },
  ]);
  for (const width of [360, 390, 768, 1440]) {
    await t.test(
      width + "px public, folders, list, reader and compose",
      async () => {
        await page.setViewportSize({ width, height: width > 700 ? 960 : 844 });
        await page.goto(root + "/about");
        await page.locator(".demo").waitFor();
        const apps = page.getByRole("link", {
          name: "Pullup apps",
          exact: true,
        });
        const directory = "https://app.example.test/apps?from=mail";
        assert.equal(await apps.getAttribute("href"), directory);
        const footer = page.getByRole("contentinfo");
        const company = footer.getByRole("link", {
          name: "PULLUP TECHNOLOGIES LTD",
          exact: true,
        });
        assert.equal(
          await company.getAttribute("href"),
          "https://app.example.test/legal",
        );
        const details = (await footer.innerText()).replace(/\s+/g, " ");
        assert.match(
          details,
          /Registered in England and Wales · Company number 17650886/,
        );
        assert.ok(
          details.includes(
            "275 New North Road, Islington #1128, London, N1 7AA, United Kingdom",
          ),
        );
        await snap("About-" + width);
        await go();
        await button("Account menu").click();
        assert.equal(await apps.getAttribute("href"), directory);
        assert.equal(await apps.getAttribute("target"), "_blank");
        assert.equal(await apps.getAttribute("rel"), "noopener noreferrer");
        await page.keyboard.press("Escape");
        await apps.waitFor({ state: "detached" });
        await snap("Inbox-" + width);
        if (width <= 980) {
          await button("Open folders").click();
          await button("Mail settings").waitFor();
          await page.goBack();
          await page.locator(".row").first().waitFor();
        }
        await page.locator(".row").first().click();
        await page
          .locator(".message")
          .getByText("Our train is running")
          .waitFor();
        await page.locator(".message").first().waitFor();
        await snap("Conversation-" + width);
        await button("Reply").click();
        await page
          .getByLabel("Message", { exact: true })
          .fill("Yes, last entry is at 11.");
        await snap("Compose-" + width);
        await page.keyboard.press("Escape");
        await page.locator("dialog").waitFor({ state: "detached" });
        if (width <= 700) {
          await page.goBack();
          await page.locator(".row").first().waitFor();
        }
        page.once("dialog", (d) => d.accept());
        await page.reload();
      },
    );
  }
  await t.test(
    "First and second page, keyboard reader, safe HTML, attachments, search and history",
    async () => {
      await go();
      await text("Load more").click();
      await page.locator(".row").nth(108).waitFor();
      await page.locator(".row").first().focus();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await text("Welcome & hello").waitFor();
      await text("Metadata only").waitFor();
      const search = page.getByLabel("Search messages");
      await search.fill("Ticket transfer");
      await page.waitForFunction(
        () => document.querySelectorAll(".row").length === 1,
      );
      await page.locator(".row").first().click();
      await text("Load older messages").click();
      await page.locator("article").nth(57).waitFor();
      await button("Clear search").click();
      await page.locator(".row").nth(90).waitFor();
    },
  );
  await t.test(
    "Spam isolates one inbound, restore, read state, archive and undo",
    async () => {
      await go();
      await page.locator(".row").first().click();
      await button("Mark read").click();
      await button("Mark unread").waitFor();
      await button("Move to Spam").click();
      await text("Moved to Spam").waitFor();
      await button("Spam").click();
      await page.locator(".row").first().click();
      await button("Restore to Inbox").first().click();
      await text("Restored to Inbox").waitFor();
      await page.locator(".rail nav button").first().click();
      await page.locator(".row").first().click();
      await page.locator(".toolbar").getByLabel("Archive").click();
      await button("Undo").click();
      await text("Change undone").waitFor();
    },
  );
  await t.test(
    "Draft survives rejection and minimization. Rapid clicks and history warnings send once",
    async () => {
      await go();
      await button("Compose").click();
      await page.locator("dialog input[type=email]").fill("guest@example.test");
      await page.getByLabel("Subject").fill("Guest list");
      await page
        .getByLabel("Message", { exact: true })
        .fill("Your booking is confirmed.");
      state.fail = 422;
      await button("Send").click();
      await text("Please revise").waitFor();
      await button("Minimize").click();
      await page.locator(".rail nav").getByText("Drafts").click();
      await page.locator(".row").first().click();
      assert.equal(
        await page.getByLabel("Message", { exact: true }).inputValue(),
        "Your booking is confirmed.",
      );
      state.fail = 0;
      state.warning = true;
      await button("Send").evaluate((b) => {
        (b as HTMLButtonElement).click();
        (b as HTMLButtonElement).click();
      });
      await text("Do not resend").waitFor();
      assert.equal(state.sends, 2);
      await text("Your booking is confirmed.").waitFor();
    },
  );
  await t.test(
    "Uncertain delivery preserves the tab-only draft and requires confirmation",
    async () => {
      await go();
      state.fail = 502;
      state.warning = false;
      await page.locator(".row").first().click();
      await button("Reply").click();
      await page.getByLabel("Message", { exact: true }).fill("Hold the door.");
      await button("Send").click();
      await text("Delivery uncertain").waitFor();
      const calls = state.sends;
      page.once("dialog", (d) => d.dismiss());
      await button("Retry send").click();
      assert.equal(state.sends, calls);
      assert.equal(
        await page.getByLabel("Message", { exact: true }).inputValue(),
        "Hold the door.",
      );
      assert.equal(
        await page.evaluate(() => localStorage.length + sessionStorage.length),
        0,
      );
      page.once("dialog", (d) => d.accept());
      await button("Discard draft").click();
      await page.locator("dialog").waitFor({ state: "detached" });
      state.fail = 0;
    },
  );
  await t.test(
    "Settings, rejected grant rollback, disabled mailbox, recovery and setup",
    async () => {
      await go();
      await button("Mail settings").click();
      const grant = page.getByLabel("Access for Rae Green");
      state.accessError = 409;
      await grant.selectOption("reply");
      await text("Please revise").waitFor();
      assert.equal(await grant.inputValue(), "view");
      state.accessError = 0;
      await grant.selectOption("reply");
      await text("Changes saved").waitFor();
      assert.equal(await grant.inputValue(), "reply");
      await page.getByLabel("Forward incoming mail").fill("owner@example.test");
      await button("Save forwarding").click();
      await page.getByRole("switch").click();
      await text("Disabled").waitFor();
      await page.getByRole("switch").click();
      await page.locator(".row").first().waitFor();
      assert.equal(state.disabled, false);
      assert.equal(state.forwarding, "owner@example.test");
      state.shared = false;
      await page.reload();
      await page.getByLabel("Address name").fill("reserved");
      await button("Create inbox").click();
      await text("Please revise").waitFor();
      await page.getByLabel("Address name").fill("nights");
      await button("Create inbox").click();
      await page.locator(".row").first().waitFor();
    },
  );
  await t.test(
    "Viewer, revoked session, picker, missing plan and no access",
    async () => {
      state.access = "viewer";
      await go();
      const before = state.writes;
      await page.locator(".row").first().click();
      await page.locator(".message").waitFor();
      assert.equal(await button("Reply").count(), 0);
      assert.equal(state.writes, before);
      state.access = "removed";
      await button("Refresh").click();
      await text("Access changed").waitFor();
      assert.equal(await page.locator(".message").count(), 0);
      state.access = "none";
      await page.reload();
      await text("Ask your workspace owner").waitFor();
      state.eligible = false;
      await page.reload();
      await text("needs Premium+").waitFor();
      state.eligible = true;
      state.workspaceCount = 0;
      await page.goto(root);
      await text("No workspaces yet").waitFor();
      state.workspaceCount = 1;
      state.access = "sender";
      await page.goto(root);
      await page.waitForURL(/workspace=nights/);
      state.workspaceCount = 2;
      await page.goto(root);
      await page.getByLabel("Search workspaces").fill("Fri");
      await text("Friday Club").click();
      await text("Incoming messages will").waitFor();
    },
  );
  await t.test(
    "Rate limit, retry, expired session and protected back navigation",
    async () => {
      await go();
      state.access = "expired";
      await button("Refresh").click();
      await page.locator(".hero").waitFor();
      assert.equal(await page.locator(".row").count(), 0);
      state.access = "sender";
      await go();
      const path = "**/api/host/inbox?*";
      await page.route(
        path,
        (r) => r.fulfill({ status: 429, json: { error: "Too many requests" } }),
        { times: 1 },
      );
      await button("Refresh").click();
      await text("Too many requests").waitFor();
      await button("Retry").click();
      await page.locator(".alert").waitFor({ state: "detached" });
      await page.locator(".row").first().click();
      await page.locator(".message").waitFor();
      await page.getByLabel("Switch workspace").click();
      state.access = "expired";
      await page.goBack();
      await page.locator(".hero").waitFor();
      assert.equal(await page.locator(".message").count(), 0);
      state.access = "sender";
    },
  );
  await t.test(
    "Slow response cannot cross workspaces. Offline recovery and sign-out across tabs",
    async () => {
      state.slowHistory = 800;
      await go();
      await page.locator(".row").first().click();
      await page.getByLabel("Switch workspace").click();
      await text("Friday Club").click();
      await text("Incoming messages will").waitFor();
      await page.waitForTimeout(900);
      assert.equal(await page.locator(".message").count(), 0);
      await go();
      await context.setOffline(true);
      await button("Refresh").click();
      await text("offline").waitFor();
      assert.equal(await page.getByRole("alert").count(), 1);
      const refreshed = page.waitForResponse(
        (response) =>
          response.url().startsWith(root + "/api/host/inbox?") && response.ok(),
      );
      await context.setOffline(false);
      await refreshed;
      await page.waitForFunction(
        () => !document.querySelector('[role="alert"]'),
      );
      const other = await context.newPage();
      await other.goto(root + "/?workspace=nights");
      await other.locator(".row").first().waitFor();
      await button("Account menu").click();
      page.once("dialog", (d) => d.accept());
      await button("Sign out").click();
      await other.locator(".hero").waitFor();
      assert.equal(await other.locator(".row").count(), 0);
      assert.deepEqual(errors, []);
    },
  );
});
