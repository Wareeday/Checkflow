# Reading a report

## Predict

`RUN` means a workflow matches the selected event. `SKIP` gives the first excluding rule. `UNKNOWN` means the available inputs do not support a confident answer. With `--required` use static job names, including spaces. `TRIGGERED` only identifies one matching static producer. `AT_RISK` flags filtered producers. Matrix names, reusable workflows, duplicated names and external apps may need manual review.

The default event is `pull_request` with action `opened` targeting `main`. Override these with `--event`, `--action` and `--branch`. For pushes specify the previous commit via `--base` and the pushed branch via `--branch`. Supply `--message` to check bracketed skip directives. Use `--files` to bypass Git. PR paths use a merge base. Tag pushes ignore path filters.

The simulator handles ordinary glob patterns, ordered exclusions, paths-ignore, branch and tag filters, PR activity types and merge_group presence. It uses picomatch with dotfiles enabled. GitHub-specific pattern syntax can differ. Patterns containing + or ? and path comparisons over 300 files return UNKNOWN. Commit trailers, runner state, step expressions, job-level conditions, matrix expansion and permissions are outside prediction. Coverage measures trigger matches only.

## Why and replay

GitHub CLI access needs readable PRs, contents and checks. Branch protection may need administrator read permission. Inaccessible sources produce warnings. Review counts use each reviewer's last decisive review. GitHub's merge status is authoritative. Observations are from the head commit, up to 100 check runs and 100 combined status entries. Test merge commits and app-specific requirements may differ. Compare by name with care. The estimated PR activity is opened for one commit and synchronize for multiple commits.

Replay compares two sets of workflow files against the same paths. Hosted replay uses up to 100 closed PRs in creation order (newest first), modeled at opening with their final paths. Renames include both paths. It does not reconstruct historical policies or measure actual runs. Supply required names explicitly. Review captured expectations and filenames before sharing. Cost samples the latest attempt's first 100 jobs per completed run, rounding each duration up to minutes. Pricing multipliers, included minutes and storage are excluded.

## Exit status

- 0 for a completed report without flagged failures.
- 1 for a predicted at-risk requirement, a failed assertion, a lost required trigger in replay or a reported blocker in why. Closed PRs also exit 1.
- 2 for runtime errors. Argument parsing errors may exit 1.

Unknown results and warnings are advisory. Inspect them before making decisions.
