# Railway deploy notes (Bun server + WebSockets + Vite static)

Checked 18 Dec 2026. Read-only research: nothing was created, linked or deployed on Railway.
"NOT CONFIRMED" = not documented or not testable read-only. Sources are given as docs slugs under `https://docs.railway.com/` (append `.md` for raw Markdown) or as CLI source at tag `v4.15.0` (`https://github.com/railwayapp/cli/blob/v4.15.0/src/commands/<file>`).

## 0. State of this Mac

| Item | Value | Source |
|---|---|---|
| Installed CLI | `railway 4.15.0` (Homebrew, `/opt/homebrew/bin/railway`, installed Dec 2025) | `railway --version` |
| Latest CLI | `v5.90.8` on GitHub (published 2026-12-18); Homebrew stable `5.90.4` | GitHub releases API, `brew info railway` |
| Logged in as | Sebastian Drazsky | `railway whoami` |
| Workspace | "Sebastian Drazsky's Projects" (only one listed), 0 projects | `railway list` |
| Repo dir linked? | No ("No linked project found") | `railway status` |
| Plan (Free / Trial / Hobby) | NOT CONFIRMED (CLI does not show it; check https://railway.com/workspace) | |
| Local Bun | 1.4.5. Docker: not installed (build must run on Railway) | `bun --version` |
| `jq` | installed (`/opt/homebrew/bin/jq`) | `which jq` |

**The docs describe CLI 5.x. 4.15.0 lacks or breaks several documented commands:**

| Docs (5.x) | In 4.15.0 |
|---|---|
| `railway scale eu-west=1` | Broken. `railway scale --help` panics: `couldn't get regions: GraphQLError("Cannot query field \"railwayMetal\" on type \"Region\".")` |
| `railway variable set KEY --stdin` | Missing. Only `railway variables --set "KEY=VALUE"` |
| `railway up --json`, `-y`, `--new`, `--name`, `-m`, `-p` | Missing. Only `-d/--detach`, `-c/--ci`, `-s`, `-e`, `--no-gitignore`, `--path-as-root`, `--verbose` |
| `railway domain list/status/update/delete` | Missing. Only `railway domain [-p PORT] [-s SERVICE] [--json] [DOMAIN]` |
| `railway restart`, `railway config init/pull/plan/apply`, `railway upgrade`, `railway volume files/browse` | Missing |

Upgrade command (changes the local tool, lead decides): `brew upgrade railway`. Whether the login session survives the upgrade: NOT CONFIRMED.

## 1. Runbook for CLI 4.15.0 (copy in order)

Run from the repo root. Replace `<ws-path>`.

```bash
cd "/Users/sebastiandrazsky/Documents/Grok Build Hackathon Vienna 2026/hilde"

# 1. project (links this directory; no prompt when -n is given and there is exactly one workspace)
railway init -n hilde

# 2. empty service, auto-linked. Pass one --variables or a TTY prompts "Enter a variable"
railway add --service hilde --variables "NODE_ENV=production"

# 3. secrets, values never typed (section 2)
set -a; source .env; set +a
railway variables --service hilde --skip-deploys \
  --set "XAI_API_KEY=$XAI_API_KEY" \
  --set "HILDE_SERVER_SECRET=$HILDE_SERVER_SECRET" \
  --set "HILDE_STAGE_ADMIN_CODE=$HILDE_STAGE_ADMIN_CODE"

# 4. deploy (build runs on Railway), build logs stream to the terminal
railway up --ci --service hilde

# 5. wait for the real deployment result
while :; do
  s=$(railway deployment list --service hilde --json --limit 1 | jq -r '.[0].status')
  echo "$s"
  case "$s" in SUCCESS) break;; FAILED|CRASHED) exit 1;; esac
  sleep 5
done

# 6. public HTTPS domain (after the app is listening, so the target port is detected)
railway domain --service hilde --json      # prints {"domain": "https://<name>.up.railway.app"}

# 7. smoke test
curl -fsS https://<name>.up.railway.app/health
bun -e 'const w=new WebSocket("wss://<name>.up.railway.app/<ws-path>");w.onopen=()=>{console.log("open");w.close()};w.onerror=()=>{console.log("error");process.exit(1)}'
```

Facts behind each step:

- `railway init -n <NAME> [-w <WORKSPACE>]` creates the project and links the directory to it and to its first environment. `-w` takes workspace ID or name; with one workspace it is auto-selected. Source: `init.rs`.
- `railway add --service <NAME>` creates an "Empty Service" and links it ("Successfully created the service ... and linked to it"). In a TTY without `--variables` it opens an interactive variable prompt; in a non-TTY it does not. Source: `add.rs`.
- `railway up` fails without a linked project. Docs (`cli/up`): scripts never create projects implicitly.
- `railway up` modes (source `up.rs`):
  - default in a TTY: streams build and deploy logs, stays attached.
  - `-d/--detach`: prints `Build Logs: <url>` and returns right after upload.
  - `-c/--ci` (or `CI=true`): streams build logs only. Exits 1 on deployment status `FAILED` or `CRASHED`. Exits 0 on `SUCCESS`, but also returns 0 when the build log stream ends. Docs (`cli/deploying`): "exit when the build completes". So exit 0 does not prove the health check passed. Always poll (step 5).
  - non-TTY without `--ci`: returns after upload, no logs.
- Status from a script: `railway deployment list --json --limit 1` (newest first; docs use `.[0].id` and `.status`). Documented statuses: `SUCCESS`, `FAILED`, `CRASHED`, `BUILDING`, `DEPLOYING`, `INITIALIZING`, `WAITING` (docs `cli/deployment`; list may be longer). Also available: `railway service status --json`, `railway status --json`. JSON field names for 4.15.0: NOT CONFIRMED (nothing linked to test against).
- Logs:
  - `railway logs --build` build logs, `railway logs --deployment` (or no flag) runtime logs, both stream.
  - `railway logs --build <DEPLOYMENT_ID>` for one deployment. IDs come from `railway deployment list`.
  - `railway logs --lines 100` fetches without streaming. `--json`, `--filter "@level:error"`.
  - Trap: with no ID, logs default to the "most recent successful deployment, or latest deployment if none succeeded" (`railway logs --help`). After a failed redeploy you see the old deployment unless you pass the failed ID.
- What gets uploaded (source `up.rs`): the linked project directory as a tarball, minus `.gitignore` matches, `.railwayignore` matches, `.git`, `node_modules`. Consequences here:
  - `.env` is in `.gitignore`, so it is not uploaded. Never use `--no-gitignore`.
  - `dist/` and `data/` are git-ignored, so the Vite build must run inside the Dockerfile.
  - Recommended `.railwayignore` (keeps notes and tests out of the image, protects `.env` twice): `.env`, `.env.*`, `vault/`, `evals/`, `tests/`.

## 2. Environment variables without leaking values

- 4.15.0 has one way: `railway variables --set "KEY=VALUE"` (repeatable). Expanding from the shell (`"XAI_API_KEY=$XAI_API_KEY"`) keeps the value out of shell history; history stores the literal `$XAI_API_KEY`.
- CLI output on set prints key names only: `Set variables XAI_API_KEY, ...`. Source: `variables.rs` `set_variables`.
- `--skip-deploys` avoids one redeploy per change. Without it, setting a variable triggers a deploy.
- The value is in the process argv for the life of the command (visible to `ps` on this Mac). Do not run with `set -x`.
- These print values in plaintext, avoid on a shared or recorded screen: `railway variables`, `railway variables --kv`, `railway variables --json`.
- `source .env` needs shell-compatible lines (`KEY=value`, quotes around values with spaces or `$`).
- Do not push `PORT` from `.env`. Railway injects `PORT` (section 7).
- 5.x only: `printf %s "$XAI_API_KEY" | railway variable set XAI_API_KEY --stdin --skip-deploys` (docs `cli/variable`).
- Same pattern for `MAZED_API_KEY` if the server needs it.
- Build-time access to variables in a Dockerfile needs `ARG <NAME>` (docs `builds/dockerfiles`). Not needed for runtime secrets.

## 3. Public domain and WebSockets

- `railway domain` with no argument generates a Railway domain `https://<name>.up.railway.app`. Maximum 1 Railway-provided domain per service. If one exists it prints "Domains already exist on the service:" and the URL. Source: `railway domain --help`, `domain.rs`.
- `up` never exposes a service by itself; a domain must be generated (docs `cli/up`).
- TLS is automatic. Plain HTTP GET on port 80 redirects to HTTPS (docs `networking/public-networking/specs-and-limits`).
- Target port: on first generation, "if your application listens on a single port, Railway's magic automatically detects and sets it as the domain's target port" (docs `networking/domains/working-with-domains#target-ports`). In 4.15.0 `--port` is passed only for custom domains, not generated ones (source `domain.rs`). Fix a wrong port in the dashboard: Service, Settings, Networking, edit icon next to the domain.
- The service can read its own host from `RAILWAY_PUBLIC_DOMAIN` (form `example.up.railway.app`, docs `variables/reference`).

WebSocket facts (docs `networking/public-networking/specs-and-limits`, `guides/sse-vs-websockets`):

| Item | Value |
|---|---|
| `wss://` on the generated domain | Supported, "websockets over HTTP/1.1" (HTTP/1.1 upgrade) |
| WebSocket idle timeout at the edge | None. "Websocket connections are exempt from these duration and inactivity limits, and can stay open indefinitely, even while idle." |
| WebSocket max duration | None documented (same sentence) |
| Plain HTTP request max duration | 15 minutes while data keeps transferring; closed after 5 minutes with no data |
| Idle HTTP/1.1 keep-alive | Closed after 60 seconds between requests |
| Request body upload | Must finish within 5 minutes |
| Headers | Max 32 KB combined |
| WebSocket message size limit | NOT CONFIRMED (not in the docs) |
| Connection or request rate limits | NOT CONFIRMED (docs give no numbers) |

- WebSockets still drop on every redeploy and on network interruptions; the docs say to implement client reconnection.
- Bun side (Bun docs `runtime/http/websockets`): `websocket.idleTimeout` defaults to 120 seconds, range 0 to 960. Bun pings the client shortly before the timeout and the pong keeps the connection open. `idleTimeout: 0` disables timeout and pings.
- Headers the app receives: `X-Real-IP`, `X-Forwarded-Proto` (always `https`), `X-Forwarded-Host`, `X-Railway-Edge`, `X-Request-Start`, `X-Railway-Request-Id`.

## 4. Build method

Use a Dockerfile. Reasons:

- "Railway will always build with a Dockerfile if it finds one" (docs `config-as-code/reference`). The file must be named `Dockerfile` (capital D) in the root of the uploaded directory. Build log shows `Using detected Dockerfile!` (docs `builds/dockerfiles`). No config file needed for detection.
- Railpack (default builder) does detect Bun: via `bun.lock`, `bun.lockb` or `engines.bun`. But "The version defaults to latest when none is configured" (https://railpack.com/languages/bun), so Bun 1.4 is not pinned unless `RAILPACK_BUN_VERSION`, `packageManager`, `engines.bun` or `.bun-version` is set, and build and start commands are inferred from `package.json` scripts. Nixpacks is not listed as a builder value any more (`RAILPACK` default, `DOCKERFILE`).
- Image tags `oven/bun:1`, `oven/bun:1.4`, `oven/bun:1.4.5`, `oven/bun:1.4-slim`, `oven/bun:1.4-alpine` exist on Docker Hub (HTTP 200 on the tags API today).

Minimal `Dockerfile` (repo has no `package.json` yet; paths and script names below are assumptions to adapt):

```dockerfile
FROM oven/bun:1.4
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build
ENV NODE_ENV=production
CMD ["bun", "run", "server/index.ts"]
```

- `bun run build` must run `vite build`; the server must serve that output directory (for example `web/dist`).
- Do not use `bun install --production`: Vite is a dev dependency and is needed for the build step.
- With Bun workspaces, copy each workspace `package.json` before `bun install`.
- Default user of the `oven/bun` image: NOT CONFIRMED. If you add `USER bun` and attach a volume, set `RAILWAY_RUN_UID=0` (section 6).

Server requirements (Bun docs `runtime/http/server`: defaults are port from `$BUN_PORT`, `$PORT`, `$NODE_PORT`, else 3000; hostname `"0.0.0.0"`). Set both explicitly:

```ts
Bun.serve({ hostname: "0.0.0.0", port: Number(process.env.PORT) || 3000, /* fetch, websocket */ });
```

`GET /health` must return 2xx fast and must not depend on xAI or any other upstream.

### Config file: read this before relying on it

**Config as Code (`railway.json`, `railway.toml`) is deprecated.** Docs `infrastructure-as-code`: "Config as Code is still read from your service repository during deploy for existing (legacy) services ... New services cannot opt into Config as Code. Existing Config as Code files stop being read on 2027-01-01 (hard cutoff)."

Whether a service created today with `railway add` still reads `railway.json`: NOT CONFIRMED. Treat the file as best effort and verify after the first deploy: the deployment details page marks settings that came from a file with a file icon (docs `config-as-code`), and the deploy must show a health check phase. If it was ignored, set the three values in the dashboard: Service, Settings: Healthcheck Path `/health`, Restart Policy, Region.

`railway.json` (repo root, next to `Dockerfile`):

```json
{
  "$schema": "https://railway.com/railway.schema.json",
  "build": {
    "builder": "DOCKERFILE",
    "dockerfilePath": "Dockerfile"
  },
  "deploy": {
    "healthcheckPath": "/health",
    "healthcheckTimeout": 60,
    "restartPolicyType": "ON_FAILURE",
    "restartPolicyMaxRetries": 10,
    "multiRegionConfig": {
      "europe-west4-drams3a": {
        "numReplicas": 1
      }
    }
  }
}
```

`railway.toml` equivalent (use one file, not both):

```toml
[build]
builder = "DOCKERFILE"
dockerfilePath = "Dockerfile"

[deploy]
healthcheckPath = "/health"
healthcheckTimeout = 60
restartPolicyType = "ON_FAILURE"
restartPolicyMaxRetries = 10
```

- TOML spelling of `multiRegionConfig`: NOT CONFIRMED (docs show it in JSON only). Prefer `railway.json`.
- Field names and values are from docs `config-as-code/reference`. `restartPolicyType` values: `ON_FAILURE`, `ALWAYS`, `NEVER`. `healthcheckTimeout` is in seconds.
- "Configuration defined in code will always override values from the dashboard" and the dashboard is not updated by it (docs `config-as-code`).
- Settings that work as plain service variables, independent of the config file (docs `variables/reference`): `RAILWAY_HEALTHCHECK_TIMEOUT_SEC`, `RAILWAY_DOCKERFILE_PATH` (default `Dockerfile`), `RAILWAY_DEPLOYMENT_OVERLAP_SECONDS` (default `0`), `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` (default 0), `RAILWAY_RUN_UID`. No variable for the health check path is documented.
- Restart policy default without any config: `On Failure`, maximum 10 restarts. `Always` is not available on Free and Trial (docs `deployments/restart-policy`).

Replacement system, needs CLI 5.x (`railway config plan`, `railway config apply --yes`), file `.railway/railway.ts`, package `npm install railway` (docs `infrastructure-as-code`, `infrastructure-as-code/reference`):

```ts
import { defineRailway, project, service } from "railway/iac";
export default defineRailway(() => {
  const hilde = service("hilde", {
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    healthcheck: "/health",
    healthcheckTimeout: 60,
    replicas: { "europe-west4-drams3a": 1 },
  });
  return project("hilde", { resources: [hilde] });
});
```

- Region key inside `replicas`: NOT CONFIRMED. The IaC reference example writes `"europe-west4"`, the regions page gives the identifier `europe-west4-drams3a`.
- Restart policy field in IaC: NOT CONFIRMED (not found in the reference).
- Risk: "By default the file owns every variable on its services. A variable that exists on Railway must be declared, marked `preserve()`, or ignored." A careless apply can remove the secrets set in step 3.
- `.railway/` is in this repo's `.gitignore`.
- Not recommended for today.

## 5. Region (Amsterdam)

- Identifier: `europe-west4-drams3a` = "EU West Metal", Amsterdam, Netherlands. Others: `us-west2`, `us-east4-eqdc4a`, `asia-southeast1-eqsg3a` (docs `deployments/regions`).
- Default: "By default, Railway deploys to your preferred region, which you can change in your Account Settings" (https://railway.com/workspace). Current preferred region of this account: NOT CONFIRMED.
- From the CLI with 4.15.0: not possible (`railway scale` panics, section 0).
- From the CLI with 5.x: `railway scale --service hilde eu-west=1` (friendly names `eu-west`, `us-east`, `us-west`, `southeast-asia`, or a region ID). Removing the replica in the old region needs `<old-region>=0` (docs `cli/scale`).
- From config: `deploy.multiRegionConfig` in `railway.json` as above, if the file is honoured (section 4).
- From the dashboard: Service, Settings, Region. Changing region causes no downtime unless a volume is attached (docs `deployments/regions`).
- Free plan has no region choice ("Cron jobs, region choice: Free No, Trial Yes"; docs `pricing/free-plan`).
- Verify at runtime: log `process.env.RAILWAY_REPLICA_REGION` at startup (docs `variables/reference`), then `railway logs --lines 20`.

## 6. Persistence (optional)

- Without a volume the container filesystem is replaced on every deploy; a JSON file written at runtime is lost.
- 4.15.0 commands: `railway volume add --mount-path /data` (attaches to the linked service), `railway volume list`, `railway volume update|detach|attach|delete`. Whether `volume add` prompts in a TTY: NOT CONFIRMED.
- Use an absolute mount path and write to `${RAILWAY_VOLUME_MOUNT_PATH}/state.json` (variable is set when a volume is attached). Do not mount over `/app`: "Volumes are not mounted as overlays" (docs `volumes`).
- Mounted when the container starts, not at build time and not during a pre-deploy command (docs `volumes`).
- Mounted as `root`. Non-root images need `RAILWAY_RUN_UID=0` (docs `volumes/reference`).
- Limits (docs `volumes/reference`): one volume per service; "Replicas cannot be used with volumes"; default size 0.5 GB on Free and Trial, 5 GB on Hobby; max volumes per project Free 1, Trial 3, Hobby 10.
- Cost for today: with a volume attached, every redeploy has "a small amount of downtime ... even if there is a healthcheck endpoint configured". Without a volume the old deployment keeps serving until the new one passes its health check.

## 7. Pitfalls

1. **PORT and host.** Railway injects `PORT`. Listen on it with host `0.0.0.0`. Otherwise the edge returns 502 "Application failed to respond" (docs `networking/troubleshooting/application-failed-to-respond`). The health check uses the same `PORT` value (docs `deployments/healthchecks`).
2. **Health check timing.** Default window is 300 seconds; any 2xx passes; the new deployment becomes active only after it passes, else the deploy is marked failed. Requests come with hostname `healthcheck.railway.app`; allow it if the server checks `Host`. Health checks continue after go-live: a replica that repeatedly fails is marked Unresponsive and restarted per restart policy, so `/health` must stay cheap (docs `deployments/healthchecks`).
3. **No health check configured** means the deployment goes live as soon as the container starts, before the server may be listening.
4. **Plan limits (plan NOT CONFIRMED).** Free plan: services "sleep after 5 to 10 minutes without outbound traffic and wake on the next request", no region choice, 0.5 GB RAM, 1 vCPU. Trial (first 30 days): no sleep, region choice, 1 GB RAM. "Limited Trial" (unverified account): "restricted outbound network access", which can block calls to the xAI API. Hobby ($5 a month) is always-on (docs `pricing/free-plan`, `pricing/plans`). Check the plan before the first deploy.
5. **Deploy duration.** Not documented. NOT CONFIRMED. Measure the first deploy (timestamps in `railway deployment list`) and plan the last deploy before the demo accordingly.
6. **Redeploys drop WebSockets.** Every `railway up` and every variable change without `--skip-deploys` replaces the container. The client needs reconnect logic. Do not deploy during the demo.
7. **Rollback.** Dashboard only: Service, Deployments tab, three dots on a previous deployment, Rollback. Restores the Docker image and the custom variables, no rebuild (docs `deployments/deployment-actions`). Image retention on Free and Trial is 24 hours (docs `pricing/plans#image-retention-policy`). No CLI rollback command exists in 4.15.0 or in the current `cli/deployment` docs.
   - `railway redeploy --service hilde -y` redeploys the latest deployment. It is not a rollback.
   - `railway down -y` removes the most recent deployment. Whether the previous one becomes active again: NOT CONFIRMED.
   - CLI fallback: check out the last good code and run `railway up --ci` again (full rebuild).
8. **`railway logs` shows the wrong deployment** after a failure (section 1). Pass the deployment ID.
9. **`railway up --ci` exit 0** is not proof of a healthy deployment (section 1). Poll the status.
10. **`railway.json` may be ignored** on a new service (section 4). Verify once, fall back to dashboard settings.
11. **CLI version drift.** Commands copied from the current docs can fail on 4.15.0 (section 0).
12. **Never pass `--no-gitignore`** to `railway up`: it would upload `.env`.

## Sources

- CLI help output on this Mac: `railway --help` and `railway <subcommand> --help` (4.15.0).
- CLI source: https://github.com/railwayapp/cli/tree/v4.15.0/src/commands (`up.rs`, `variables.rs`, `add.rs`, `init.rs`, `domain.rs`).
- Railway docs, fetched today: `cli/up`, `cli/deploying`, `cli/deployment`, `cli/variable`, `cli/domain`, `cli/scale`, `cli/volume`, `cli/down`, `cli/upgrade`, `config-as-code`, `config-as-code/reference`, `infrastructure-as-code`, `infrastructure-as-code/reference`, `builds/dockerfiles`, `builds/railpack`, `deployments/healthchecks`, `deployments/regions`, `deployments/restart-policy`, `deployments/deployment-actions`, `deployments/serverless`, `networking/public-networking`, `networking/public-networking/specs-and-limits`, `networking/domains/working-with-domains`, `networking/troubleshooting/application-failed-to-respond`, `guides/sse-vs-websockets`, `variables/reference`, `volumes`, `volumes/reference`, `pricing/plans`, `pricing/free-plan`.
- Railpack: https://railpack.com/languages/bun
- Bun docs (via Context7 `/oven-sh/bun`): `runtime/http/server`, `runtime/http/websockets`.
- Docker Hub tags API: `https://hub.docker.com/v2/repositories/oven/bun/tags/<tag>`.
