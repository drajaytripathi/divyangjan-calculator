"""Automatically commit and push the repo to GitHub after a green build.

Usage:
    python tools/git_autopush.py ["optional commit message"]

Behaviour:
  * Stages every change (respecting .gitignore, so scratch/build/large files
    are never committed).
  * If nothing is staged, prints a message and exits 0 (nothing to push).
  * Otherwise commits with the supplied message (or a default timestamped
    message) and pushes the current branch to its 'origin' remote.

Non-fatal by design: git-not-found, offline, or push errors are reported on
stderr with a non-zero exit code, but nothing is ever modified or deleted.
run_tests.py treats a non-zero code as a WARNING only, so a transient network
problem can never fail an otherwise green, fully tested build.

Git resolution order: PATH -> portable install (LOCALAPPDATA\\Programs\\Git)
-> Program Files\\Git. Auth uses the configured Git Credential Manager (GCM),
so no password is typed; a cached GitHub token is reused if present.
"""
import os
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def find_git():
    """Locate a git executable across PATH and the usual Windows install spots."""
    found = shutil.which("git")
    if found:
        return found
    local = os.environ.get("LOCALAPPDATA", "")
    candidates = [
        Path(local) / "Programs" / "Git" / "cmd" / "git.exe",
        Path(r"C:\Program Files\Git\cmd\git.exe"),
        Path(r"C:\Program Files (x86)\Git\cmd\git.exe"),
    ]
    for c in candidates:
        if c.exists():
            return str(c)
    return None


def run(git, args, check=False):
    """Run a git command; never block on an interactive credential prompt."""
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")
    proc = subprocess.run(
        [git, *args], cwd=ROOT, capture_output=True, text=True, env=env
    )
    if check and proc.returncode != 0:
        raise RuntimeError(
            f"git {' '.join(args)} failed (exit {proc.returncode}):\n"
            f"{proc.stdout}{proc.stderr}"
        )
    return proc


def main(argv):
    git = find_git()
    if not git:
        print("git_autopush: git executable not found - skipping push.", file=sys.stderr)
        return 1

    inside = run(git, ["rev-parse", "--is-inside-work-tree"])
    if inside.returncode != 0 or inside.stdout.strip() != "true":
        print("git_autopush: not inside a git work tree - skipping.", file=sys.stderr)
        return 1

    run(git, ["add", "-A"], check=True)

    # exit 0 from --quiet means the index matches HEAD -> nothing to commit.
    if run(git, ["diff", "--cached", "--quiet"]).returncode == 0:
        print("git_autopush: nothing to commit.")
        return 0

    message = argv[0] if argv else f"Auto-build sync {datetime.now():%Y-%m-%d %H:%M:%S}"
    commit = run(git, ["commit", "-m", message], check=True)
    if commit.stdout.strip():
        print(commit.stdout.strip())

    branch = run(git, ["rev-parse", "--abbrev-ref", "HEAD"]).stdout.strip() or "main"
    push = run(git, ["push", "origin", f"HEAD:{branch}"])
    if push.returncode != 0:
        print(
            "git_autopush: COMMIT saved locally but PUSH failed "
            "(offline or auth). Re-run 'python tools/git_autopush.py' when back online.",
            file=sys.stderr,
        )
        if push.stderr.strip():
            print(push.stderr.strip(), file=sys.stderr)
        return 1

    if push.stderr.strip():
        print(push.stderr.strip())
    print(f"git_autopush: pushed {branch} -> origin.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
