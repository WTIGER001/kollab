"""Kollab deploy hooks. Run under deploy.sh's exclusive checkout lock."""
from contextlib import contextmanager
import gzip
import shutil
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import tempfile

IMAGES = {"go-backend": "api", "caddy": "caddy", "media-preview": "media-preview"}
PREFIX = "ghcr.io/wtiger001/kollab-"
TAG = re.compile(r"[0-9a-f]{40}|(?:macro-next|macros|audit)-[0-9a-f]{12}")


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def db_id(compose):
    ids = output(*compose, "ps", "--all", "-q", "db").split()
    if len(ids) != 1:
        raise RuntimeError("Expected one database container")
    return ids[0]


@contextmanager
def maintenance(db):
    # Same lock used by ClusterCoordinator for coordinated application exports.
    with subprocess.Popen(["docker", "exec", "-i", db, "psql", "-XqAt",
                           "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "arkollab"],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as session:
        def query(sql):
            session.stdin.write(sql + "\n")
            session.stdin.flush()
            if session.stdout.readline().strip() != "ok":
                raise RuntimeError("Could not hold the workspace maintenance lock")

        try:
            query("SET lock_timeout='30s'; SELECT 'ok' FROM pg_advisory_lock("
                  "hashtextextended('kollab:maintenance',0));")
            yield
            query("SELECT 'ok';")
        finally:
            session.stdin.close()
            session.wait(timeout=15)


def verify(archive, db):
    # Read the gzip trailer as well as the PostgreSQL payload before rotation.
    with gzip.open(archive, "rb") as stream:
        while stream.read(1024 * 1024):
            pass
    with tarfile.open(archive, "r:gz") as bundle:
        for name in (".env", "Caddyfile", "docker-compose.yml", "database.dump"):
            member = bundle.getmember(name)
            if not member.isfile() or not member.size:
                raise RuntimeError("Incomplete deployment backup")
        if not bundle.getmember("uploads").isdir():
            raise RuntimeError("Expected uploads directory")
        with subprocess.Popen(["docker", "exec", "-i", db, "pg_restore", "-f", "/dev/null"],
                              stdin=subprocess.PIPE) as restore:
            with bundle.extractfile("database.dump") as dump, restore.stdin:
                shutil.copyfileobj(dump, restore.stdin)
            if restore.wait():
                raise RuntimeError("Database archive could not be read")


def snapshot(folder, db):
    if not Path("uploads").is_dir() or Path("uploads").is_symlink():
        raise RuntimeError("Expected the shared uploads directory")
    with tempfile.TemporaryDirectory(dir=folder) as work:
        archive = Path(work) / "backup.tar.gz"
        dump = Path(work) / "database.dump"
        with maintenance(db):
            with dump.open("wb") as f:
                subprocess.run(["docker", "exec", db, "pg_dump", "-Fc", "-U",
                                "postgres", "arkollab"], stdout=f, check=True)
            subprocess.run(["tar", "-czf", str(archive), ".env", "Caddyfile",
                            "docker-compose.yml", "uploads", "-C", work, dump.name], check=True)
        verify(archive, db)
        with archive.open("rb") as f:
            os.fsync(f.fileno())
        archive.replace(folder / "pending.tar.gz")


def check_release(compose, revision):
    for service, image in IMAGES.items():
        expected = PREFIX + image + ":" + revision
        ids = output(*compose, "ps", "--all", "-q", service).split()
        if not ids:
            raise RuntimeError("Missing service: " + service)
        image_id = output("docker", "image", "inspect", "-f", "{{.Id}}", expected)
        for container in ids:
            state = output("docker", "inspect", "-f",
                           "{{.State.Status}} {{.Config.Image}} {{.Image}}", container)
            if state != f"running {expected} {image_id}":
                raise RuntimeError("Unexpected container state for " + service)
    subprocess.run([*compose, "exec", "-T", "db", "pg_isready", "-U", "postgres",
                    "-d", "arkollab"], check=True)


def clean_images(revision):
    containers = output("docker", "ps", "-aq", "--no-trunc").split()
    if not containers:
        raise RuntimeError("No containers found, skipping cleanup")
    used = set(output("docker", "inspect", "-f", "{{.Image}}", *containers).split())
    listing = output("docker", "image", "ls", "--no-trunc", "--format",
                     "{{.Repository}} {{.Tag}} {{.ID}}")
    repos = {PREFIX + image for image in IMAGES.values()}
    for line in listing.splitlines():
        repo, tag, image_id = line.split()
        if repo not in repos or not TAG.fullmatch(tag) or tag == revision or image_id in used:
            continue
        ref = repo + ":" + tag
        if output("docker", "image", "inspect", "-f", "{{.Id}}", ref) != image_id:
            raise RuntimeError("Image tag changed during cleanup")
        subprocess.run(["docker", "image", "rm", "--no-prune", ref], check=True)


def main(action, command):
    compose = command.split()
    revision = os.environ["KOLLAB_RELEASE"]
    if not re.fullmatch("[a-f0-9]{40}", revision) or output("git", "rev-parse", "HEAD") != revision:
        raise RuntimeError("Unexpected release checkout")
    os.umask(0o077)
    root = Path.cwd()
    folder = root.with_name(root.name + ".backups")
    folder.mkdir(mode=0o700, exist_ok=True)
    if folder.is_symlink() or folder.stat().st_uid != os.geteuid() or folder.stat().st_mode & 0o077:
        raise RuntimeError("Expected a private, operator-owned backup directory")
    latest = folder / "latest.tar.gz"
    pending = folder / "pending.tar.gz"
    if pending.is_symlink() or latest.is_symlink():
        raise RuntimeError("Unexpected backup symlink")
    if action == "prepare":
        if pending.exists():
            # A retry must not overwrite the only pre-migration snapshot.
            verify(pending, db_id(compose))
        elif output(*compose, "ps", "--all", "-q", "db"):
            snapshot(folder, db_id(compose))
        elif latest.exists() or re.search(r"(?m)^KOLLAB_RELEASE=.", Path(".env").read_text()):
            raise RuntimeError("Existing installation has no database container")
        return
    if action != "finish":
        raise ValueError(action)
    check_release(compose, revision)
    db = db_id(compose)
    if not pending.exists():  # first installation
        snapshot(folder, db)
    verify(pending, db)
    pending.replace(latest)
    print("Verified local deployment backup:", latest, flush=True)
    clean_images(revision)


if __name__ == "__main__":
    main(*sys.argv[1:])
