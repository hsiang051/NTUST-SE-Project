#!/usr/bin/env bash
set -euo pipefail

revision=${GITHUB_SHA:?Set GITHUB_SHA to the published commit}
if [[ ! "$revision" =~ ^[0-9a-f]{40}$ ]]; then
  printf 'Expected a full Git commit SHA.\n' >&2
  exit 1
fi

main_ref=refs/heads/main
deployment_ref=refs/heads/deploy/production
compose_file=compose.prod.yml
image=${IMAGE_REF:?Set IMAGE_REF to the published GHCR image}
if [[ "$image" != "ghcr.io/hsiang051/ntust-se-project:$revision" ]]; then
  printf 'Expected the GHCR image tagged with the published commit SHA.\n' >&2
  exit 1
fi

refs=$(git ls-remote --refs origin "$main_ref" "$deployment_ref")
main_tip=$(awk -v ref="$main_ref" '$2 == ref { print $1 }' <<< "$refs")
if [[ -z "$main_tip" ]]; then
  printf 'Could not resolve %s.\n' "$main_ref" >&2
  exit 1
fi
if [[ "$revision" != "$main_tip" ]]; then
  printf 'Skipping %s because main has advanced to %s.\n' "$revision" "$main_tip"
  exit 0
fi

if ! compose=$(git show "$revision:$compose_file" | awk -v image="$image" '
  $0 == "    image: \"${APP_IMAGE:-ntust-se-project:prod}\"" {
    $0 = "    image: \"" image "\""
    replaced++
  }
  { print }
  END { if (replaced != 1) exit 1 }
'); then
  printf 'Expected one APP_IMAGE line in %s.\n' "$compose_file" >&2
  exit 1
fi

# Build the generated branch's single-file tree without changing the source checkout.
blob=$(printf '%s\n' "$compose" | git hash-object -w --stdin)
tree=$(printf '100644 blob %s\t%s\n' "$blob" "$compose_file" | git mktree)
previous=$(awk -v ref="$deployment_ref" '$2 == ref { print $1 }' <<< "$refs")
set --
if [[ -n "$previous" ]]; then
  git fetch --no-tags --depth=1 origin "$deployment_ref"
  if [[ "$(git rev-parse FETCH_HEAD)" != "$previous" ]] ||
     [[ "$(git ls-tree --name-only "$previous")" != "$compose_file" ]]; then
    printf 'Unexpected deployment branch state. Inspect %s and rerun.\n' "$deployment_ref" >&2
    exit 1
  fi
  if [[ "$(git rev-parse "$previous^{tree}")" == "$tree" ]]; then
    printf '%s already points to a manifest for %s.\n' "$deployment_ref" "$image"
    exit 0
  fi
  set -- -p "$previous"
fi

commit=$(git -c user.name='github-actions[bot]' \
  -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit-tree "$tree" -m "deploy: $revision" "$@")
git push origin "$commit:$deployment_ref"
printf 'Published %s for %s.\n' "$deployment_ref" "$image"
