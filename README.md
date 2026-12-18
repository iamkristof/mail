# Pullup Mail

A standalone, same-origin TypeScript application for workspace email. The Node server serves a bundled React client, a public sample inbox at `/about`, a liveness probe and a small authenticated HTTP interface. The app holds no mail provider or database credentials.

## Run locally

Use Node 24.24 and npm. From the repository root run

```sh
npm ci
cp .env.example .env
npm run dev
```

Open http://localhost:3000. The signed-out sample works without an upstream server. For integrated development, run an isolated Pullup instance on localhost port 3001 and use its local test session. Never use production credentials for development. Restart the dev command after changing source or configuration.

## Check the build

```sh
npm run lint
npm test
npm run build
CHROME_BIN=/usr/bin/chromium npm run e2e
```

Use an installed Chromium executable. On macOS, set CHROME_BIN to the executable inside your browser's application bundle. The browser suite injects a deterministic upstream on loopback. No live account, mail provider or payment service is used. Set CAPTURES to an output directory to export synthetic screenshots. Test fixtures cannot be enabled by runtime flags.

## Container smoke check

```sh
bash test/container.sh
```

Build output includes the server bundle and local static assets. Production requires an HTTPS APP_URL and HTTPS PULLUP_API_ORIGIN without paths or trailing slashes. Port 3000 listens on all interfaces inside the container. Only the reverse proxy should be Internet-facing. Disable request URL, header and body logging at the proxy. Keep APP_URL and the Pullup session cookie domain aligned. Health indicates process availability only. The signed-out workspace endpoint returns 401 locally. Validate the upstream separately.

## Data boundaries

The gateway accepts only specific methods and paths, validates mutation origins and creates fresh upstream headers. Untrusted email HTML becomes text. Drafts exist only in the current tab. Leaving a mailbox clears its state. The account menu signs out of Pullup across products in this browser. The demonstration is entirely in memory. No supported endpoint switches providers.

Inter is bundled under the SIL Open Font License. The Pullup mark belongs to Pullup.
