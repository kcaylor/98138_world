# Deploying 98138.world on Fly.io

The site is one small Python service (`web/`, feature 008) in one Docker image. **The site's files
are built on the owner's machine and the deploy only ships them** (since 2026-12-12):
`scripts/deploy.sh` builds `web/site-output` with the CLI library, then `fly deploy` uploads it and
the `Dockerfile` copies it into the image with the service, after the service's start-up check. The
build is skipped when nothing that affects the maps changed (the committed `cli/` tree, the
prebuild code, the price snapshot), so a change to pages, styles or scripts deploys in minutes.
`Dockerfile.from-source` keeps the earlier way, everything built on Fly's builder from the pinned
sources ("Rebuilding from source" below).

The site build installs the CLI library, downloads the pinned public datasets (~561 MB: ~10.8 MB for the
first six maps, plus 385 MB of MOD17A3 NPP and 147 MB of MODIS-Aqua chlorophyll for `living-planet`,
feature 012, plus 0.7 MB of GPCP and 17.8 MB of NSIDC sea ice in 60 files for `rainfall`, feature
013; each checked by SHA-256 or, for the ERDDAP file, a content SHA-256), and prebuilds every
map in every frame combination (8 × 5 = 40 variants, combinations A–E, about 6 MB each) plus a Winkel tripel version of five
maps (feature 016; 45 variants in all, about 28 MB more) into `/site`. The builder needs about
650 MB of RAM at peak (the NPP GeoTIFF is read strip by strip, never decoded whole) and a little
over 1 GB of disk for the dataset cache.
The running container only serves those files: it never downloads data or builds maps, and it
fits Fly's smallest machine (shared-cpu-1x, 256 MB; measured ~60 MB RSS).

Map pages show price estimates (feature 011) from the committed BrickLink price snapshot
`cli/src/lego_image_processor/data/bricklink_price_guide.json`, installed with the CLI as package
data. The image build never calls BrickLink and holds no BrickLink credentials. Until a complete
snapshot is committed, the `Dockerfile` builds without prices (`ARG PREBUILD_PRICES=--no-prices`,
no price panel). After committing one, deploy with `--build-arg PREBUILD_PRICES=` (or change that
default) and the prebuild then **fails** if the snapshot is missing or partial. See "Refreshing
prices" below.

Map templates (feature 016): the prebuild also builds a Winkel tripel version of five maps for
every template the project owner has confirmed (its default `--templates`). The template file
ships with the CLI as package data, so the `Dockerfile` is unchanged and the build needs no new
dependency (pyproj is for the maintainer tool only). The committed `winkel-tripel` was confirmed
by the project owner on 2026-11-24, so the image builds 45 variants, 40 kit (A–E) and 5 Winkel
(`/healthz` reports `"variants":45`); with A–C only it was 29, about a fifth more than the kit only
(measured locally: 151 MB in 51 s for the kit only, 180 MB in 61-63 s with Winkel). A template
that is not confirmed gives no variants, and the build log says "not confirmed by the project
owner". Deploying is the owner's step, as for every deploy.

Configuration: `fly.toml` (app `world-98138`, region `sjc`, internal port 8080, forced HTTPS,
auto stop/start with `min_machines_running = 0`, health check `GET /healthz`), `Dockerfile`
(two stages, `python:3.11.18-slim-bookworm`, runs as uid 10001), `.dockerignore`.

Not affiliated with or endorsed by The LEGO Group.

## 0. Before you start

- For prices on the site: a complete price snapshot is committed (`git ls-files cli/src/
  lego_image_processor/data/bricklink_price_guide.json` prints it) and the deploy passes
  `--build-arg PREBUILD_PRICES=`. Without both, the site builds without price estimates.
- `flyctl` installed and logged in: `fly auth login` (check with `fly auth whoami`).
- Run every command below from the repository root (where `fly.toml` is).
- Optional local check (needs Docker; see "Smoke test" at the end).

## 1. Create the app (once)

```bash
fly apps create world-98138
```

If the name is taken, pick another (for example `world-98138-site`), change `app = ...` in
`fly.toml` to match, and use that name below wherever `world-98138` appears.

## 2. Deploy

```bash
scripts/deploy.sh                 # build web/site-output if needed, check it, fly deploy
```

It needs a clean tree (commit first; the manifest records the commit the maps were built from,
shown in the site footer), a Python with the CLI and web packages (`web/.venv`, or `PYTHON=...`),
the git-ignored price snapshot (or `--no-prices`) and `fly auth login`. Options: `--build-only`,
`--rebuild` (build even if nothing changed), `--no-prices`. The image is built on Fly's remote
builder (no local Docker needed) from the uploaded context, about 300 MB with the built site. A first deploy of an app with an HTTP service allocates a shared IPv4 and a
dedicated IPv6 address. Check:

```bash
fly status
fly ips list
curl -fsS https://world-98138.fly.dev/healthz     # {"status":"ok","variants":45,...}
open https://world-98138.fly.dev/
```

If `fly ips list` shows no IPv6 address, run `fly ips allocate-v6`; if it shows no IPv4, run
`fly ips allocate-v4 --shared`.

`fly deploy` may create two machines for redundancy. One is enough for this site:
`fly scale count 1` (optional).

## 3. Certificates for the domain

```bash
fly certs add 98138.world
fly certs add www.98138.world
```

Each command prints the DNS records Fly expects. Use the addresses it prints (they are the same
as `fly ips list`).

## 4. DNS records at Hover

The domain's nameservers are `ns1.hover.com` and `ns2.hover.com`, so the records are edited at
Hover: sign in → Domains → `98138.world` → **DNS** tab.

1. **Delete** the parking records: the `A` record for `@` that points at Hover's parking address,
   and any `*` (wildcard) or `www` record Hover created for parking or forwarding. Also turn off
   any Hover domain forwarding for the domain.
2. **Add** these records (Hover's "Add a record"; leave TTL at the default):

| Type | Hostname | Value |
|---|---|---|
| `A` | `@` | the IPv4 address from `fly ips list` (type `v4`, shared) |
| `AAAA` | `@` | the IPv6 address from `fly ips list` (type `v6`) |
| `CNAME` | `www` | `world-98138.fly.dev` |

3. Optional, to let Fly issue the certificate before DNS propagates or if validation stalls:
   `fly certs setup 98138.world` (and for `www.98138.world`) prints an
   `_acme-challenge` `CNAME` record (hostname `_acme-challenge` or `_acme-challenge.www`, value
   ending in `.flydns.net`). Add it exactly as printed.

## 5. Check

```bash
fly certs check 98138.world           # wait for "Ready" / issued certificate
fly certs check www.98138.world
dig +short A 98138.world               # the Fly IPv4
dig +short AAAA 98138.world            # the Fly IPv6
curl -sI https://98138.world/ | head -5                    # 200
curl -sI https://www.98138.world/about | grep -i location  # 301 to https://98138.world/about
curl -fsS https://98138.world/healthz
```

DNS changes at Hover usually show within minutes; allow up to an hour. Certificates are issued
once the `A`/`AAAA` records resolve to Fly.

## Updating the site

Commit, then `scripts/deploy.sh`. The maps are rebuilt only when the committed `cli/` tree,
`web/src/web98138/{__init__,prebuild,catalog}.py` or the price snapshot changed; otherwise the
previous `web/site-output` is shipped with the new pages and scripts (the footer then still names
the commit the maps were built at).

### Rebuilding from source

`fly deploy --dockerfile Dockerfile.from-source --build-arg GIT_COMMIT=$(git rev-parse HEAD)
--build-arg PREBUILD_PRICES="--prices cli/src/lego_image_processor/data/bricklink_price_guide.json"`
builds everything on Fly's builder from the pinned sources (about 25 minutes: every dataset is
downloaded and every variant rebuilt), as every deploy did before 2026-12-12.

Useful: `fly logs` (startup and errors; access logs are off for privacy), `fly status`,
`fly machine list`. To avoid cold starts set `min_machines_running = 1` in `fly.toml` and redeploy
(one always-on 256 MB machine).

## Refreshing prices

Map pages show two whole-dollar estimates per map (every piece; on top of one kit), never a price
per part. The BrickLink API Terms of Use (https://www.bricklink.com/v3/terms_of_use_api.page) limit
how long item information may be stored and shown, so the snapshot with per-part prices
(`cli/src/lego_image_processor/data/bricklink_price_guide.json`) is **git-ignored**: it is fetched
fresh before a deploy, read by the Docker build stage, and never committed, served or copied into
the runtime image. Refresh and redeploy about once a week (project owner, 2026-12-01).

The four credentials live in the project's 1Password vault; `cli/bricklink.op.env` holds only
`op://` references to them, which `op run` (1Password CLI) resolves for the one command. Give `op`
the project's service account token (`OP_SERVICE_ACCOUNT_TOKEN`), or sign in to the CLI with an
account that can read the vault. Without 1Password, export the four `BRICKLINK_*` variables
yourself and drop the `op run … --` prefix. The token's IP and mask on BrickLink's API registration
page must allow this machine's public IP (exit 7 `TOKEN_IP_MISMATCHED` otherwise; IP 0.0.0.0 with
mask 0.0.0.0 allows any address).

```bash
cd cli
export OP_SERVICE_ACCOUNT_TOKEN=…      # the 1Password service account token; never commit it
op run --env-file bricklink.op.env -- poetry run lego-image-processor parts prices fetch -o /tmp/smoke.json --lot 98138:140
op run --env-file bricklink.op.env -- poetry run lego-image-processor parts prices fetch -o src/lego_image_processor/data/bricklink_price_guide.json
# if it stops: rerun the same command with --resume
poetry run pytest tests/unit/prices/test_packaged_snapshot.py   # complete, covers every bundled recipe
git status --short                                               # the snapshot must not appear
cd ..
scripts/deploy.sh                    # a new snapshot changes the build key: the site is rebuilt
```

`scripts/deploy.sh --no-prices` builds the site with no price panel. The credentials never go
into the repository, the image or Fly secrets.

To check the site build locally without the network:
`python -m web98138.prebuild --out /tmp/site --prices cli/tests/fixtures/prices/bricklink_price_guide.json`
(`--no-prices` builds pages without the price panel; `--allow-partial-prices` accepts a partial
snapshot, and the pages then say it is partial).

## Smoke test with Docker (optional, for anyone with Docker)

```bash
scripts/deploy.sh --build-only                         # web/site-output
docker build --platform linux/amd64 -t world-98138 .
docker run --rm world-98138 id                         # uid=10001(app)
docker run --rm -d --name w98 -p 8080:8080 --memory 256m world-98138
curl -fsS http://localhost:8080/healthz                 # {"status":"ok","variants":45,...}
curl -s -o /dev/null -w "%{http_code} %{content_type}\n" \
  http://localhost:8080/maps/ocean-sst/B/download/sheets-letter   # 200 application/pdf
docker stats --no-stream w98                            # memory well under 256 MiB
docker image ls world-98138                             # runtime image size
docker stop w98
```

The image build needs network access to PyPI only; `Dockerfile.from-source` also downloads the
datasets listed in `cli/src/lego_image_processor/data/datasets.json`.
