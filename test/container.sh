#!/usr/bin/env bash
set -euo pipefail
image="pullup-mail-smoke:$(git rev-parse --short HEAD)"
docker build --pull -t "$image" .
container="$(docker run -d --read-only --cap-drop ALL --security-opt no-new-privileges \
  -e APP_URL=https://mail.example.test -e PULLUP_API_ORIGIN=https://app.example.test "$image")"
trap 'docker rm -f "$container" >/dev/null' EXIT
test "$(docker inspect --format '{{.Config.User}}' "$container")" = node
docker exec "$container" node -e '
(async()=>{
 const assert=require("node:assert/strict")
 assert.notEqual(process.getuid(),0)
 for(const [path,status] of [["/healthz",200],["/",200],["/about",200],["/api/mail/workspaces",401]]){
 const r=await fetch("http://127.0.0.1:3000"+path,{signal:AbortSignal.timeout(4000)})
 assert.equal(r.status,status)
 }
})().catch(()=>process.exit(1))'
echo 'Non-root Docker health and signed-out smoke checks passed.'
