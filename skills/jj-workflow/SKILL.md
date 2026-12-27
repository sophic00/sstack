---
name: jj-workflow
description: >-
  Jujutsu (jj) workflows: commit/split diffs (up to 1k prod LOC),
  check/move/merge/rebase bookmarks, workspace cleanup, and op-log recovery. Use
  for jj or commit splitting.
---

# JJ Workflow

Safe, non-interactive Jujutsu (`jj`) operations in `.jj` repos (never run mutating `git` commands).

## Non-interactive & safety rules

- Pass `--no-pager` on read commands (`log`, `status`, `diff`, `op log`, `bookmark list`, `workspace list`), and `--ignore-working-copy` when another agent may edit the checkout.
- Pass `-m "<msg>"` or `--stdin` on `describe`, `commit`, `split`, `squash`, `new`. Never use interactive flags (`-i`, bare `jj split`, `jj diffedit`, bare `jj resolve`).
- Before multi-step rewrites, splits, or merges, record op ID: `jj --no-pager op log -n 1 --no-graph -T 'self.id().short() ++ "\n"'` (recover with `jj op restore <op-id>` or `jj undo`).
- **Exclude-before-create:** `jj` snapshots untracked files automatically. Before writing local skills, plans, handoffs, or screenshots inside a repo, append the path to `$(git rev-parse --git-path info/exclude)` (never `.gitignore`). If already snapshotted, exclude first then run `jj file untrack <path>`.
- **No AI commit trailers:** Never add `Co-Authored-By:` AI attribution trailers to commit messages.

## Split a diff into atomic signed commits

- **Size cap:** Keep each commit at **<= 1,000 production LOC** (excluding tests and generated files) so every commit remains human-reviewable.
- Inspect `jj --no-pager diff --stat`, group paths in dependency order (types/schema -> core -> wiring -> tests/docs), and split sequentially by fileset (never `-i`):
  `jj split -r <rev> -m "<type(scope): subject>" <path1> <path2>`
  Use `-o <dest>`, `-A <rev>`, `-B <rev>`, or `-p` for out-of-order placement; `jj absorb` to fold small fixes into mutable ancestors.
- Verify order and GPG signatures:
  `jj --no-pager log -n 10 --no-graph -T 'change_id.short() ++ " " ++ commit_id.short() ++ " " ++ if(signature, signature.status(), "unsigned") ++ " " ++ description.first_line() ++ "\n"'`

## Bookmark ancestry, merge/rebase & conflicts

1. Verify exact bookmark names via `jj --no-pager bookmark list` before merging or moving (never guess between similarly named bookmarks). Then fetch and check ancestry: `jj git fetch`, `jj --no-pager log -r '<base>::@ | @::<base> | ancestors(<base>, 2)'`, `jj --no-pager diff -f <base> --stat`.
2. Merge (`jj new @ <target> -m "merge: <target> into <current>"`) or rebase (`jj rebase -b @ -d <target>`).
3. Resolve conflicts non-interactively: list via `jj --no-pager resolve --list`, edit `<<<<<<<` / `%%%%%%%` / `+++++++` markers cleanly, confirm `jj --no-pager status` shows zero conflicts.
4. Update bookmark (`jj bookmark set <name> -r @`). Push (`jj git push --bookmark <name>`) only when explicitly asked.

## Sibling workspaces & safe cleanup

- Create isolated workspace: `jj workspace add --name <name> -r <rev> ../<dir>`.
- Before removing any workspace in `jj --no-pager workspace list`, check `jj --no-pager diff -r '<ws>@' --stat` and `jj --no-pager log -r '<ws>@'`; remove only confirmed clean ones via `jj workspace remove <name>` (or `jj workspace forget <name>` + delete dir).
- **Plain-copy guard:** Sibling directories without `.jj`/`.git` cannot be checked via `jj` — report them and ask before deleting.

## Custom date/author commits (explicit request only)

When explicitly asked for backdated/authored metadata, keep signing enabled (`--config 'signing.behavior="own"'`) alongside `--author` / `--config` timestamp overrides and verify via `jj --no-pager show --stat`.
