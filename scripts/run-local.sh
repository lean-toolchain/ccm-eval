#!/usr/bin/env bash
# Run the evaluation locally, judging with your Claude subscription (claude CLI) instead of a paid API.
#
# usage: scripts/run-local.sh [paper-id ...]        (no ids = every paper in papers.yaml)
#
# env:
#   CCM       path to ccm's dist/cli.js       (default: ../claim-coverage-map/dist/cli.js)
#   PROVIDER  ccm judge provider              (default: claude-code)
#   MODEL     model passed to the provider    (default: claude-opus-5-5 for claude-code)
#   REPOS     where paper repos are cloned    (default: .local/repos)
#   OUT       results directory               (default: .local/results)
#   FORCE=1   rerun papers that already have a coverage.json
#   AUTHOR_LINKS=1  let ccm read authors' declarations (default: blind)
#   KEEP_BUILDS=1   keep each paper's work dir and .lake (default: deleted after the paper)
set -euo pipefail
cd "$(dirname "$0")/.."
CCM=${CCM:-../claim-coverage-map/dist/cli.js}
PROVIDER=${PROVIDER:-claude-code}
[ "$PROVIDER" = claude-code ] && MODEL=${MODEL:-claude-opus-5-5}
REPOS=${REPOS:-.local/repos}
OUT=${OUT:-.local/results}
mkdir -p "$REPOS" "$OUT/author" "$OUT/logs"
[ -f "$CCM" ] || { echo "ccm not built: $CCM (run pnpm build in claim-coverage-map)" >&2; exit 1; }

# papers.yaml rows are one-line flow maps: - { id: x, arxiv: "y", repo: o/r, commit: sha }
rows=$(python3 -c '
import re,sys
for l in open("papers.yaml"):
    m=dict(re.findall(r"(\w+):\s*\"?([^,\"}]+?)\"?\s*(?=,|})", l))
    if "id" in m: print(m["id"], m["arxiv"], m["repo"], m["commit"])
')

want=" $* "
ok=0; fail=0
while read -r id arxiv repo sha; do
  [ $# -eq 0 ] || [[ "$want" == *" $id "* ]] || continue
  dest="$OUT/ccm-$id"
  if [ -f "$dest/out/coverage.json" ] && [ -z "${FORCE:-}" ]; then echo "skip $id (done)"; continue; fi
  dir="$REPOS/$(basename "$repo")"
  [ -d "$dir/.git" ] || git clone -q "https://github.com/$repo" "$dir"
  git -C "$dir" fetch -q origin "$sha" 2>/dev/null || true
  git -C "$dir" checkout -q "$sha"
  cp "$dir/formalization.yaml" "$OUT/author/$id.yaml" 2>/dev/null || rm -f "$OUT/author/$id.yaml"
  work="$OUT/work/$id"; rm -rf "$work"
  args=(run --paper "$arxiv" --repo "$(cd "$dir" && pwd)" --commit "$sha" --provider "$PROVIDER" --workdir "$work")
  [ -n "${MODEL:-}" ] && args+=(--model "$MODEL")
  [ -n "${AUTHOR_LINKS:-}" ] || args+=(--no-author-links)
  echo "== $id ($(date +%H:%M))"
  if node "$CCM" "${args[@]}" >"$OUT/logs/$id.log" 2>&1 && [ -f "$work/out/coverage.json" ]; then
    rm -rf "$dest"; mkdir -p "$dest"
    cp -r "$work/out" "$dest/"; cp "$work"/claims.json "$work"/verdicts.json "$work"/decls.json "$dest/" 2>/dev/null || true
    ok=$((ok+1))
  else
    echo "   failed, see $OUT/logs/$id.log"; tail -3 "$OUT/logs/$id.log" | sed 's/^/   /'; fail=$((fail+1))
  fi
  # Lean builds take several GB per paper: keep only one paper's worth on disk (KEEP_BUILDS=1 to keep)
  [ -n "${KEEP_BUILDS:-}" ] || rm -rf "$work" "$dir/.lake"
done <<<"$rows"

echo "done: $ok ok, $fail failed"
[ -d node_modules/yaml ] || npm install --no-save yaml@2 >/dev/null
node scripts/score.mjs "$OUT" papers.yaml labels > "$OUT/results.md"
echo "score: $OUT/results.md"
