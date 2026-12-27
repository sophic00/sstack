#!/usr/bin/env bash
# Create or remove an isolated base-revision checkout for side-by-side UI diff capture.
# Supports both Jujutsu (.jj) workspaces and Git (.git) worktrees without touching <repo>.
# Usage:
#   base_worktree.sh up <repo> <base-rev> <dest-dir>
#   base_worktree.sh down <repo> <dest-dir>
set -euo pipefail

cmd="${1:-}"
case "$cmd" in
  up)
    if [[ $# -lt 4 ]]; then
      echo "usage: base_worktree.sh up <repo> <base-rev> <dest-dir>" >&2
      exit 2
    fi
    repo="$(cd "$2" && pwd)"
    rev="$3"
    dest="$4"
    mkdir -p "$(dirname "$dest")"
    name="$(basename "$dest")"
    if [[ -d "$dest" ]]; then
      echo "base checkout already exists at $dest"
      exit 0
    fi
    if [[ -d "$repo/.jj" ]]; then
      jj -R "$repo" workspace add --name "$name" -r "$rev" "$dest"
    elif [[ -d "$repo/.git" ]] || git -C "$repo" rev-parse --git-dir >/dev/null 2>&1; then
      git -C "$repo" worktree add --detach "$dest" "$rev"
    else
      echo "error: $repo has neither .jj nor .git" >&2
      exit 1
    fi
    echo "created base checkout at $dest ($rev)"
    ;;
  down)
    if [[ $# -lt 3 ]]; then
      echo "usage: base_worktree.sh down <repo> <dest-dir>" >&2
      exit 2
    fi
    repo="$(cd "$2" && pwd)"
    dest="$3"
    name="$(basename "$dest")"
    if [[ -d "$repo/.jj" ]]; then
      jj -R "$repo" workspace remove "$name" 2>/dev/null || {
        jj -R "$repo" workspace forget "$name" 2>/dev/null || true
        rm -rf -- "$dest"
      }
    elif [[ -d "$repo/.git" ]] || git -C "$repo" rev-parse --git-dir >/dev/null 2>&1; then
      git -C "$repo" worktree remove --force "$dest" 2>/dev/null || {
        rm -rf -- "$dest"
        git -C "$repo" worktree prune
      }
    else
      rm -rf -- "$dest"
    fi
    echo "removed base checkout $dest"
    ;;
  *)
    echo "usage: base_worktree.sh up <repo> <base-rev> <dest-dir> | down <repo> <dest-dir>" >&2
    exit 2
    ;;
esac
