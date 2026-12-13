#!/usr/bin/env bash
set -euo pipefail

image=${1:?Usage: bash .github/scripts/smoke-container.sh IMAGE}
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
platform=$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image")
if [[ "$platform" != linux/amd64 ]]; then
  printf 'Expected linux/amd64, got %s\n' "$platform" >&2
  exit 1
fi

container=''
mock=''
cleanup() {
  local status=$?
  local resource cleanup_failed=0
  for resource in "$container" "$mock"; do
    [[ -n "$resource" ]] || continue
    if (( status != 0 )); then
      printf 'Logs for container %s\n' "$resource" >&2
      docker logs "$resource" >&2 || true
    fi
    docker rm --force "$resource" >/dev/null || cleanup_failed=1
  done
  if (( cleanup_failed )); then
    exit 1
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

app_url=http://127.0.0.1:3000
mock_url=http://127.0.0.1:54321
export SMOKE_BOOK_ID=00000000-0000-4000-8000-000000000001
export SMOKE_BOOK_TITLE='Docker Browse Smoke Book'

# Both containers share a loopback-only network namespace owned by the mock.
mock=$(docker create --pull=never --platform linux/amd64 --network none \
  --mount "type=bind,src=$script_dir/mock-supabase.mjs,dst=/tmp/mock-supabase.mjs,readonly" \
  --env "SMOKE_SUPABASE_URL=$mock_url" --env SMOKE_BOOK_ID --env SMOKE_BOOK_TITLE \
  --entrypoint node "$image" /tmp/mock-supabase.mjs)
docker start "$mock" >/dev/null

container=$(docker create --pull=never --platform linux/amd64 --init --network "container:$mock" \
  --env "NUXT_PUBLIC_APP_BASE_URL=$app_url" \
  --env "NUXT_PUBLIC_SUPABASE_URL=$mock_url" \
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

docker exec -i --env SMOKE_BOOK_ID --env SMOKE_BOOK_TITLE "$container" node --input-type=module <<'JS'
import { setTimeout as delay } from 'node:timers/promises'

function request(url) {
  return fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
  })
}

const appUrl = process.env.NUXT_PUBLIC_APP_BASE_URL
const mockUrl = process.env.NUXT_PUBLIC_SUPABASE_URL
const deadline = performance.now() + 60_000

async function waitUntilReady(name, check) {
  while (true) {
    try {
      if (await check()) return
      throw new Error('Unexpected health response')
    } catch (cause) {
      if (performance.now() >= deadline) throw new Error(`${name} did not become ready`, { cause })
      await delay(1000)
    }
  }
}

await waitUntilReady('Application', async () => {
  const health = await request(new URL('/api/health', appUrl))
  return health.status === 200 && (await health.json()).status === 'ok'
})
console.log('/api/health returned HTTP 200 and status ok')
await waitUntilReady('Mock Supabase', async () => (await request(new URL('/health', mockUrl))).status === 204)

const home = await request(appUrl)
const contentType = home.headers.get('content-type') ?? ''
if (home.status !== 200 || !contentType.startsWith('text/html')) {
  throw new Error(`Expected an HTML homepage, got HTTP ${home.status} (${contentType})`)
}

// Check visible SSR markup, excluding Nuxt's serialized hydration payload.
const markup = (await home.text()).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
const cards = markup.matchAll(/<a\b[^>]*\shref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)
const bookHref = `/books/${process.env.SMOKE_BOOK_ID}`
const card = Array.from(cards).find(([, href]) => href === bookHref)
if (!card?.[2].replace(/<[^>]*>/g, ' ').includes(process.env.SMOKE_BOOK_TITLE)) {
  throw new Error(`Homepage returned HTTP 200 without rendering the Browse result ${bookHref}`)
}
console.log('/ returned HTTP 200 and rendered the Browse book title and detail link in SSR HTML')
JS

docker stop --time 35 "$container" >/dev/null
state=$(docker inspect --format '{{.State.Status}} {{.State.ExitCode}}' "$container")
if [[ "$state" != 'exited 0' ]]; then
  printf 'Expected a clean shutdown, got %s\n' "$state" >&2
  exit 1
fi
printf 'Container stopped cleanly (exit code 0)\n'
