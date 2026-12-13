#!/usr/bin/env bash
set -euo pipefail

image=${1:?Usage: bash .github/scripts/smoke-container.sh IMAGE}
platform=$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image")
if [[ "$platform" != linux/amd64 ]]; then
  printf 'Expected linux/amd64, got %s\n' "$platform" >&2
  exit 1
fi

container=''
cleanup() {
  local status=$?
  if [[ -n "$container" ]]; then
    if (( status != 0 )); then
      docker logs "$container" >&2 || true
    fi
    docker rm --force "$container" >/dev/null || exit 1
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

container=$(docker create --pull=never --platform linux/amd64 --init --network none \
  --env NUXT_PUBLIC_APP_BASE_URL=http://127.0.0.1:3000 \
  --env NUXT_PUBLIC_SUPABASE_URL=https://supabase-smoke.invalid \
  --env NUXT_PUBLIC_SUPABASE_KEY=local-smoke-placeholder \
  --env NUXT_PUBLIC_SUPABASE_COOKIE_OPTIONS_SECURE=false \
  "$image")
docker start "$container" >/dev/null

uid=$(docker exec "$container" id -u)
if [[ "$uid" == 0 ]]; then
  printf 'Container is running as root\n' >&2
  exit 1
fi
printf 'Container user verified (UID %s)\n' "$uid"

docker exec -i "$container" node --input-type=module <<'JS'
import { readFile, readdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'

function request(path) {
  return fetch(`http://127.0.0.1:3000${path}`, {
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
  })
}

const deadline = performance.now() + 60_000
while (true) {
  try {
    const health = await request('/api/health')
    if (health.status !== 200 || (await health.json()).status !== 'ok') {
      throw new Error(`Unhealthy response from /api/health (HTTP ${health.status})`)
    }
    break
  } catch (error) {
    if (performance.now() >= deadline) throw error
    await delay(1000)
  }
}
console.log('/api/health returned HTTP 200 and status ok')

const assetDir = '.output/public/_nuxt'
const entries = await readdir(assetDir, { withFileTypes: true })
const stylesheet = entries.find(entry => entry.isFile() && entry.name.endsWith('.css'))
if (!stylesheet) throw new Error(`No built stylesheet in ${assetDir}`)

const assetPath = `/_nuxt/${encodeURIComponent(stylesheet.name)}`
const response = await request(assetPath)
const contentType = response.headers.get('content-type') ?? ''
if (response.status !== 200 || contentType.split(';', 1)[0] !== 'text/css') {
  throw new Error(`Expected CSS from ${assetPath}, got HTTP ${response.status} (${contentType})`)
}

const expected = await readFile(`${assetDir}/${stylesheet.name}`)
const body = Buffer.from(await response.arrayBuffer())
if (expected.length === 0 || !body.equals(expected)) {
  throw new Error(`Response from ${assetPath} did not match the non-empty build output`)
}
console.log(`${assetPath} returned HTTP 200 and matched the built stylesheet (${body.length} bytes)`)
JS

docker stop --time 35 "$container" >/dev/null
state=$(docker inspect --format '{{.State.Status}} {{.State.ExitCode}}' "$container")
if [[ "$state" != 'exited 0' ]]; then
  printf 'Expected a clean shutdown, got %s\n' "$state" >&2
  exit 1
fi
printf 'Container stopped cleanly (exit code 0)\n'
