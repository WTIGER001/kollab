"""Exercise release sequencing without a Docker daemon or a deployment host."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import tarfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
REVISION = "a" * 40


class ReleaseScriptsTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / "checkout"
        self.root.mkdir()
        self.backups = self.root.with_name("checkout.backups")
        (self.root / "uploads").mkdir()
        (self.root / "uploads" / "sample").write_text("content")
        self.bin = self.root / "bin"
        self.bin.mkdir()
        for name in ("build.sh", "deploy.sh", "media-preview.ref", "release_retention.py", "Caddyfile", "docker-compose.yml"):
            shutil.copy2(ROOT / name, self.root / name)
        self.original_env = "JWT_SECRET=test-only\nSYNC_SIGNING_KEY=test-only\nKOLLAB_RELEASE=previous\n"
        (self.root / ".env").write_text(self.original_env)
        self.log = self.root / "commands.jsonl"
        self.env = {**os.environ, "PATH": f"{self.bin}:{os.environ['PATH']}",
                    "RELEASE_TEST_LOG": str(self.log)}
        self.write_executable("git", f"#!/bin/sh\necho {REVISION}\n")
        self.write_executable("flock", "#!/bin/sh\nexit 0\n")
        self.write_executable("sleep", "#!/bin/sh\nexit 0\n")
        self.write_executable("docker", r"""#!/usr/bin/env python3
import json, os, sys
args = sys.argv[1:]
with open(os.environ['RELEASE_TEST_LOG'], 'a') as log:
    log.write(json.dumps(args) + '\n')
if args == ['buildx', 'version'] and os.environ.get('NO_BUILDX_PLUGIN'):
    sys.exit(1)
if args == ['compose', 'pull'] and os.environ.get('FAIL_PULL'):
    sys.exit(1)
tag = os.getenv('KOLLAB_RELEASE')
prefix = 'ghcr.io/wtiger001/kollab-'
if args[:2] == ['compose', 'ps']:
    if args[-1] == 'go-backend':
        if not os.getenv('NO_REPLICAS'):
            print('api-one\napi-two')
    else:
        print(args[-1])
if args[:2] == ['exec', 'api-two'] and os.environ.get('FAIL_SECOND_REPLICA'):
    sys.exit(1)
if 'psql' in args:
    for line in sys.stdin:
        print("ok", flush=True)
if 'pg_dump' in args:
    print("example dump")
if 'pg_restore' in args:
    sys.exit(1 if os.getenv('BAD_DUMP') or not sys.stdin.read() else 0)
if args[0] == "ps":
    print("app\nstopped")
if args[0] == 'inspect':
    if args[-1] == 'stopped':
        print('current\nprotected')
    else:
        name = 'api' if args[-1].startswith('api-') else args[-1]
        if name == 'caddy' and os.getenv("BAD_CADDY"):
            sys.exit(1)
        print('running', prefix + name + ':' + tag, 'current')
if args[:2] == ['image', 'inspect']:
    print('current' if args[-1].endswith(tag) else 'old')
if args[:2] == ['image', 'ls']:
    print(prefix+'api', tag, 'current')
    print(prefix+'api', 'b'*40, 'old')
    print(prefix+'media-preview', 'audit-123456abcdef', 'old')
    print(prefix+'caddy', 'c'*40, 'protected')
    print(prefix+'api', 'local', 'manual')
    print(prefix+'api-other', 'a'*40, 'unrelated')
    print('other-app', 'b'*40, 'other')
    print('<none> <none> dangling')
""")

    def write_executable(self, name, content):
        path = self.bin / name
        path.write_text(content)
        path.chmod(0o755)

    def run_script(self, name, *args, **env):
        return subprocess.run(["bash", str(self.root / name), *args], env={**self.env, **env},
                              capture_output=True, text=True, timeout=30)

    def commands(self):
        return [json.loads(line) for line in self.log.read_text().splitlines()]

    def test_deployment_pulls_before_replacement_and_checks_both_replicas(self):
        result = self.run_script("deploy.sh")
        self.assertEqual(result.returncode, 0, result.stderr)
        commands = self.commands()
        self.assertLess(commands.index(["compose", "pull"]),
                        commands.index(["compose", "up", "-d", "--no-build", "--pull", "never"]))
        self.assertFalse(any("build" in command for command in commands))
        self.assertEqual({command[1] for command in commands if command[0] == "exec" and "wget" in command},
                         {"api-one", "api-two"})
        self.assertEqual((self.root / ".env").read_text().count("KOLLAB_RELEASE="), 1)
        self.assertIn(f"KOLLAB_RELEASE={REVISION}", (self.root / ".env").read_text())

    def test_rotates_one_backup_and_removes_only_unused_kollab_releases(self):
        self.backups.mkdir(mode=0o700)
        latest = self.backups / "latest.tar.gz"
        latest.write_bytes(b"prior")
        result = self.run_script("deploy.sh")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(list(self.backups.iterdir()), [latest])
        self.assertEqual(latest.stat().st_mode & 0o077, 0)
        with tarfile.open(latest) as archive:
            self.assertIn(b"KOLLAB_RELEASE=previous", archive.extractfile(".env").read())
            self.assertEqual(archive.extractfile("uploads/sample").read(), b"content")
            self.assertIn("database.dump", archive.getnames())
        commands = self.commands()
        self.assertLess(next(i for i,c in enumerate(commands) if "pg_restore" in c),
                        next(i for i,c in enumerate(commands) if c[:2] == ["compose","up"]))
        self.assertEqual([c for c in commands if c[:2] == ["image","rm"]], [
            ["image","rm","--no-prune","ghcr.io/wtiger001/kollab-api:" + "b"*40],
            ["image","rm","--no-prune","ghcr.io/wtiger001/kollab-media-preview:audit-123456abcdef"]])

    def test_invalid_snapshot_prevents_replacement(self):
        result = self.run_script("deploy.sh", BAD_DUMP="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.root / ".env").read_text(), self.original_env)
        self.assertFalse(any(c[:2] in (["compose", "up"], ["image","rm"]) for c in self.commands()))

    def test_failed_rollout_keeps_backup_and_retry_reuses_pre_migration_dump(self):
        self.backups.mkdir(mode=0o700)
        latest = self.backups / "latest.tar.gz"
        latest.write_bytes(b"prior")
        result = self.run_script("deploy.sh", BAD_CADDY="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(latest.read_bytes(), b"prior")
        pending = (self.backups / "pending.tar.gz").read_bytes()
        self.assertFalse(any(c[:2] == ["image","rm"] for c in self.commands()))
        result = self.run_script("deploy.sh")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(latest.read_bytes(), pending)
        self.assertEqual(sum("pg_dump" in c for c in self.commands()), 1)

    def test_failed_download_preserves_release_selection_and_running_containers(self):
        result = self.run_script("deploy.sh", FAIL_PULL="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.root / ".env").read_text(), self.original_env)
        self.assertFalse(any(command[:2] == ["compose", "up"] for command in self.commands()))

    def test_unhealthy_second_replica_fails_release(self):
        result = self.run_script("deploy.sh", FAIL_SECOND_REPLICA="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("API replica failed its health check: api-two", result.stderr)

    def test_missing_replicas_fail_release(self):
        result = self.run_script("deploy.sh", NO_REPLICAS="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("No running API replicas", result.stderr)

    def test_local_build_targets_server_and_loads_all_images_without_publishing(self):
        result = self.run_script("build.sh")
        self.assertEqual(result.returncode, 0, result.stderr)
        builds = [command for command in self.commands() if command[:2] == ["buildx", "build"]]
        self.assertEqual(len(builds), 3)
        for build in builds:
            self.assertIn("linux/amd64", build)
            self.assertIn("--load", build)
            self.assertNotIn("--push", build)
        self.assertTrue(builds[-1][-1].endswith((self.root / "media-preview.ref").read_text().strip()))

    def test_local_build_supports_native_arm_and_custom_tag(self):
        result = self.run_script("build.sh", "--platform", "linux/arm64", "--tag", "review")
        self.assertEqual(result.returncode, 0, result.stderr)
        builds = [command for command in self.commands() if command[:2] == ["buildx", "build"]]
        for build in builds:
            self.assertIn("linux/arm64", build)
            self.assertTrue(build[build.index("--tag") + 1].endswith(":review"))

    def test_local_build_supports_homebrew_standalone_buildx(self):
        self.write_executable("docker-buildx", '#!/bin/sh\nexec docker buildx "$@"\n')
        result = self.run_script("build.sh", NO_BUILDX_PLUGIN="1")
        self.assertEqual(result.returncode, 0, result.stderr)
        builds = [command for command in self.commands() if command[:2] == ["buildx", "build"]]
        self.assertEqual(len(builds), 3)

    def test_local_build_rejects_invalid_options_before_docker(self):
        for args in (("--tag",), ("--platform", "windows/amd64"), ("--tag", "bad/tag")):
            with self.subTest(args=args):
                self.assertNotEqual(self.run_script("build.sh", *args).returncode, 0)
        self.assertFalse(self.log.exists())


if __name__ == "__main__":
    unittest.main()
