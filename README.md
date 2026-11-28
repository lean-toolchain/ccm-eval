# ccm-eval

Evaluation of [Claim Coverage Map](https://github.com/lean-toolchain/claim-coverage-map) on papers with public Lean formalizations.

The workflow references the action as `lean-toolchain/claim-coverage-map@main`, so a change pushed to ccm is evaluated on the next run. Every result records the ccm version and commit it ran with.

## Run

Actions → **Evaluate ccm** → *Run workflow*. Requires the `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` secret, matching `provider`. Inputs:

| Input | Default | |
|---|---|---|
| `provider` | `anthropic-api` | `anthropic-api` or `openai-compatible` (OpenAI API) |
| `model` | `claude-sonnet-5-5` | judge model ID |
| `papers` | all | comma-separated ids from `papers.yaml` |
| `author-links` | `false` | `false` = blind mode |

Each paper runs as its own job (`ccm-<id>` artifact with the report). The **score** job writes the metrics to the run summary and the `eval-results` artifact.

## Method

- **Blind mode**: ccm ignores author declarations (`formalization.yaml`, blueprint, docstrings), like an independent reviewer.
- **Labels**, in priority order: human labels in [`labels/`](labels/), then the authors' own `formalization.yaml` in the paper repository (results it lists = formalized; results it does not list = not declared).
- **Primary metric — candidates**: ccm's job is to put the right Lean declarations in front of a human. Ground truth is the declarations the authors list in their own `formalization.yaml` (`lean:`); we measure how often they appear among ccm's candidates, and are judged related. Status labels are left to humans.
- **Secondary metrics** (targets from the ccm PRD, proxy labels):
  - main-result gaps caught as `missing` / `corollary_only` (≥ 90%)
  - automatic `verified` not backed by the label (≤ 2%)
  - declared-formalized results that ccm found, share left for human review

Author-derived labels are a proxy — a result missing from `formalization.yaml` might still be formalized. Add human labels to make the scores authoritative.

## Papers

[`papers.yaml`](papers.yaml): 19 AxiomMath formalizations (Lean 4.26–4.36), commits pinned.

## Running locally (Claude subscription)

API runs cost money per token. To judge with your Claude subscription instead, run on your machine
with the `claude` CLI logged in:

```sh
(cd ../claim-coverage-map && pnpm build)
scripts/run-local.sh                     # every paper in papers.yaml
scripts/run-local.sh biswal zeta-h123    # selected papers
```

Results and the score land in `.local/results/` (`results.md`). Finished papers are skipped;
`FORCE=1` reruns them. Needs elan/lake; the first build of each paper downloads the Mathlib cache.
