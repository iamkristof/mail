import { build } from "esbuild";
import { cp, mkdir, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
const dev = process.argv.includes("--dev");
await rm("dist", { recursive: true, force: true });
await mkdir("dist/assets", { recursive: true });
await cp("public", "dist/assets", { recursive: true });
await cp(
  "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  "dist/assets/inter.woff2",
);
await cp(
  "node_modules/@fontsource-variable/inter/LICENSE",
  "dist/assets/Inter-LICENSE.txt",
);
await Promise.all([
  build({
    entryPoints: ["server/main.ts"],
    platform: "node",
    target: "node24",
    format: "cjs",
    bundle: true,
    outfile: "dist/server.cjs",
  }),
  build({
    entryPoints: ["src/main.tsx"],
    external: ["/inter.woff2"],
    target: "es2022",
    bundle: true,
    minify: !dev,
    define: {
      "process.env.NODE_ENV": JSON.stringify(
        dev ? "development" : "production",
      ),
    },
    outfile: "dist/assets/app.js",
  }),
]);
if (dev)
  process.loadEnvFile &&
    (await import("node:fs")).existsSync(".env") &&
    process.loadEnvFile(".env");
if (dev)
  spawn(process.execPath, ["dist/server.cjs"], {
    stdio: "inherit",
    env: {
      APP_URL: "http://localhost:3000",
      PULLUP_API_ORIGIN: "http://localhost:3001",
      ...process.env,
    },
  });
