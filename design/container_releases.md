# Container releases

The production host runs prebuilt `linux/amd64` images. [Deploy](../.github/workflows/deploy.yml) serializes releases from `main`. It calls [Verify](../.github/workflows/verify.yml) once with `release: true`. Pull requests trigger Verify directly with artifact uploads disabled. Only Deploy listens for pushes to `main`.

## Build and verification

The frontend job restores the npm download cache keyed by the lockfile and runs `npm ci --prefer-offline`, lint, Vitest and the TypeScript/Vite production build. It uploads the resulting `frontend/dist/` as `caddy-<commit>` for a release. The backend suite still uses `-count=1` with real PostgreSQL containers and requires statement coverage above 60%. Release script checks run alongside both suites.

A read-only `compile-api` job runs concurrently with verification. It uses the Go 1.26 patch line, the runner’s default build parallelism and `CGO_ENABLED=0 GOOS=linux GOARCH=amd64`. The production Go module and compiler cache key includes both `go.mod` and `go.sum`, separate from the coverage job’s `go.sum` key. The resulting stripped binary is uploaded as `api-<commit>`.

The image matrix waits for both jobs to succeed. Each application image downloads its named artifact from the current run into `release/build/`, fails on a digest mismatch and checks its entry file. Artifacts expire after seven days and can be replaced on a full rerun. BuildKit selects the `prebuilt` stage with `BUILD_SOURCE=prebuilt`. Linked copies keep the changing application files independent of the cached runtime layers, including Chromium. The API image explicitly restores mode 0755 on the downloaded executable.

## Published images

| Image | Build source |
| --- | --- |
| `ghcr.io/wtiger001/kollab-api:<commit>` | [API Dockerfile](../api/Dockerfile), `release/build/server` |
| `ghcr.io/wtiger001/kollab-caddy:<commit>` | [Caddy Dockerfile](../Caddy.Dockerfile), `release/build/` web assets |
| `ghcr.io/wtiger001/kollab-media-preview:<commit>` | `WTIGER001/media-preview` at the full SHA in `media-preview.ref` |

`<commit>` is the full Kollab commit SHA, never a moving `latest` tag. OCI labels record the repository and release revision. Tags are a release convention, not a registry-enforced immutability guarantee; avoid overwriting published release tags. The converter pin is shared with local builds. Updating it requires reviewing the converter change and publishing a new Kollab release.

```mermaid
sequenceDiagram
    participant CI as GitHub Actions
    participant Registry as GHCR
    participant Host as DigitalOcean
    par Verification
        CI->>CI: Run backend, frontend and script checks and retain web build
    and API compilation
        CI->>CI: Compile and retain Linux binary
    end
    CI->>Registry: Package and publish three images after both succeed
    CI->>Host: Check out verified commit through SSH
    Host->>Registry: Authenticate and pull release images
    Host->>Host: Stage and validate the deployment backup
    Host->>Host: Persist tag and recreate containers without builds
    Host->>Host: Check replicas, service image identities and PostgreSQL
    Host->>Host: Promote backup, remove obsolete local release tags
```

## Docker Hub availability on CI runners

The backend job pulls `pgvector/pgvector:pg16` and `testcontainers/ryuk:0.13.0` before running Go tests. On pull failure it tries Google's `mirror.gcr.io` and retags the same image name and version locally so Testcontainers can reuse it. Keep the Ryuk tag aligned with `ReaperDefaultImage` when updating testcontainers-go. A failed fallback stops verification.

The image jobs select the mirrored BuildKit image if the normal pull fails. BuildKit tries the same mirror for Docker Hub base images with Docker Hub as the upstream. This affects only public build dependencies. GHCR release tags, production Compose pulls and the coverage gate are unchanged.

## Authentication boundary

The image jobs have `contents: read` and `packages: write`. The deployment job has `contents: read` and `packages: read`. Jobs use the built-in `GITHUB_TOKEN`; no registry PAT is saved in the repository or server environment. The SSH deployment forwards its masked token, logs in using standard input, and stores Docker authentication in a mode-restricted temporary `DOCKER_CONFIG` directory removed by an exit trap. Neither images nor build contexts contain `.env` or uploads. Manual private-package downloads require a separate operator login with package read access.

This follows [GitHub's container publication workflow](https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images) and uses [Docker's GitHub Actions layer cache](https://docs.docker.com/build/cache/backends/gha/) with a separate cache scope per image.

## Deployment and failure behavior

`deploy.sh` derives `KOLLAB_RELEASE` from the checked-out Git HEAD and executes `docker compose pull` before changing containers. Production Compose contains image references and no build definitions. After successful pulls, the script atomically rewrites only the release-tag setting in `.env`, preserving other values and restricting the file to mode 0600. `up -d --no-build --pull never` cannot compile or fetch a different release during replacement. Existing volumes and extra Caddy sites remain configured.

Build/publication/download failures leave the prior containers running. Startup failures are reported without claiming success. Health checks enumerate all API containers, including stopped containers, and verify each directly. No running APIs also fails. Operators additionally verify the public `/api/health` route and authentication. Selecting an older image does not undo database migrations; rollback requires compatibility assessment and is not automatic.

## Deployment retention

`deploy.sh` locks the checkout directory using Linux `flock` before selecting the commit. The CI concurrency group also serializes Git checkout. The two calls to [release_retention.py](../release_retention.py) run under the same lock. The script needs Python 3.9+, tar and the database image's PostgreSQL client tools.

1. After pulling, `prepare` uses a separate psql session to take the exclusive `hashtextextended('kollab:maintenance',0)` advisory lock used by [ClusterCoordinator](../api/internal/postgres/cluster.go). It runs `pg_dump -Fc` against the existing database and archives the dump with shared uploads, .env, Caddyfile and the checked-out Compose definition. It releases the lock before validation. The .env records the prior tag. Fetch the matching Git revision when recovering old service definitions.
2. Staging uses a private temporary directory in a mode 0700 sibling named after the checkout with a `.backups` suffix. Validation reads the gzip stream, checks required members and sends the database member through `pg_restore -f /dev/null`. This checks readability without modifying a database. A validated file is renamed to `pending.tar.gz`. First installs without a prior release or database take the snapshot after startup.
3. After API health checks, `finish` compares the running service tags and image IDs with the selected local images, checks PostgreSQL readiness and validates the candidate again. An atomic rename replaces `latest.tar.gz`. A failed rollout leaves the existing latest file and any validated pending candidate intact. A retry rechecks and reuses the candidate to protect pre-migration data.
4. Image removal is by explicit reference with `docker image rm --no-prune`. Only the three repositories above with full SHA tags or known historical `audit-`, `macros-` and `macro-next-` tags followed by 12 hex digits qualify. Current tags, any IDs used by running or stopped containers, manual tags, database images, volumes, caches and remote packages are excluded. Failure during deletion fails the job after promotion. No global prune or force flag is used.

Production Compose uses a shared `json-file` logging policy with `max-size=10m` and `max-file=2` per container, including each replica. Docker applies it when creating containers. Application audit retention and page version history are separate.

## Local build

`build.sh` uses `docker buildx build --load`, defaults to `linux/amd64` and tag `local`, and builds the three images sequentially. `--platform linux/arm64` supports native ARM development; `--tag` selects a local image tag. Converter source uses its pinned Git URL. Local builds use the working tree and do not publish, deploy, or start containers. The same Dockerfiles default to their `source` stages locally. These stages compile from the API and repository contexts with bounded Go parallelism and a 2 GiB Node heap. Local builds require no CI artifacts.

The script detects both `docker buildx` and Homebrew's standalone `docker-buildx` executable. This supports Colima installations without rewriting the operator's global Docker configuration. If neither is installed, it exits with installation instructions before building.

## Verification

`python3 -m unittest discover -s tests -p 'test_release_scripts.py'` exercises the scripts with a fake Docker CLI: download-before-replacement ordering, no compilation on the host, preservation of the selected release on a failed download, failure for an unhealthy or absent API, and local architecture/tag/load behavior. The reusable verification workflow runs these checks. The image jobs validate packaging and registry access before deployment. Compare successful runs using the time between workflow creation and completion, including runner queues. Parallel jobs overlap, so adding their durations overstates elapsed time.

See [Administrator deployment instructions](../user_guide/admin_deployment_guide.md).
