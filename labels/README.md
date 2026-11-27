# Labels

One file per paper, `labels/<id>.yaml`. A label is the correct status of a result:

```yaml
by: reviewer-name
labels:
  "Theorem 1.1": missing     # verified | weakened | corollary_only | assumed | missing
  "Lemma 2.3": verified
```

Labels here take precedence over labels derived from the authors' `formalization.yaml`.
Results without any label are not scored.
