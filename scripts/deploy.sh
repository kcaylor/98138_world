#!/usr/bin/env bash
# Build the 98138.world site on this machine, then deploy it to Fly.io (docs/deploy.md).
#
#   scripts/deploy.sh              build if needed, then fly deploy
#   scripts/deploy.sh --build-only build if needed, do not deploy
#   scripts/deploy.sh --rebuild    build even if nothing that affects the maps changed
#   scripts/deploy.sh --no-prices  build without price estimates
#
# The maps are built into web/site-output (git-ignored) with the CLI library and the per-user
# dataset cache (missing datasets are fetched and verified). The build is skipped when nothing
# that affects the output changed since the last one: the committed cli/ tree, the prebuild code,
# the price snapshot and the build options (the "build key", kept in web/site-output/.build-key).
# A change to page templates, styles or scripts only (web/src/web98138/templates, static, app.py)
# never needs one; those files go into the image directly.
#
# Tracked files must be committed first, so every build matches a commit (manifest.json records
# it). Python: $PYTHON, else web/.venv/bin/python (cd web && uv venv --python 3.11 &&
# uv pip install -e ../cli -e .). Not affiliated with or endorsed by The LEGO Group.
set -euo pipefail

die() { echo "deploy.sh: $*" >&2; exit 1; }

root=$(git rev-parse --show-toplevel)
cd "$root"

deploy=1 rebuild=0 prices=1
for arg in "$@"; do
  case "$arg" in
    --build-only) deploy=0 ;;
    --rebuild) rebuild=1 ;;
    --no-prices) prices=0 ;;
    -h|--help) sed -n '2,19p' "$0"; exit 0 ;;
    *) die "unknown option $arg (see --help)" ;;
  esac
done

[ -z "$(git status --porcelain --untracked-files=no)" ] \
  || die "commit or stash your changes first, so the build matches a commit"

py=${PYTHON:-web/.venv/bin/python}
[ -x "$py" ] || die "no Python at $py; set PYTHON or create web/.venv (see the header of this script)"
"$py" -c "import lego_image_processor, web98138" 2>/dev/null \
  || die "$py cannot import lego_image_processor and web98138; install ../cli and . into it"

snapshot=cli/src/lego_image_processor/data/bricklink_price_guide.json
if [ "$prices" = 1 ]; then
  [ -f "$snapshot" ] || die "no price snapshot at $snapshot (use --no-prices, or see docs/deploy.md \"Refreshing prices\")"
  price_args=(--prices "$snapshot")
  price_key=$(shasum -a 256 "$snapshot" | cut -d' ' -f1)
else
  price_args=(--no-prices)
  price_key=none
fi

# Everything the built output depends on, as committed (the tree is clean, checked above).
key=$( {
  echo "cli $(git rev-parse HEAD:cli)"
  for f in __init__.py prebuild.py catalog.py; do echo "$f $(git rev-parse HEAD:web/src/web98138/$f)"; done
  echo "prices $price_key"
} | shasum -a 256 | cut -d' ' -f1)

out=web/site-output
if [ "$rebuild" = 0 ] && [ -f "$out/.build-key" ] && [ "$(cat "$out/.build-key")" = "$key" ]; then
  echo "Site output is up to date (built at commit $(cat "$out/.build-commit" 2>/dev/null || echo '?')); not rebuilding."
else
  echo "Building the site into $out (this takes a while when maps changed) ..."
  rm -rf "$out.new"
  GIT_COMMIT=$(git rev-parse HEAD) "$py" -m web98138.prebuild --out "$out.new" --fetch "${price_args[@]}"
  echo "$key" > "$out.new/.build-key"
  git rev-parse HEAD > "$out.new/.build-commit"
  rm -rf "$out"
  mv "$out.new" "$out"
fi

# the service's start-up check, here too, before anything is uploaded
"$py" -c "from web98138.catalog import Catalog; Catalog.load('$out')"
echo "Site output: $(du -sh "$out" | cut -f1), $("$py" -c "import json; print(len(json.load(open('$out/manifest.json'))['maps']))") maps."

if [ "$deploy" = 1 ]; then
  command -v fly >/dev/null || die "flyctl is not installed (docs/deploy.md)"
  fly deploy
fi
