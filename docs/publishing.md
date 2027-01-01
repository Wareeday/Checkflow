# Publishing CheckFlow

The [publishing workflow](https://github.com/Wareeday/Checkflow/actions/workflows/publish.yml) distributes the tested HTML and VSIX from a GitHub release. A separate job adds links to the README after the public endpoints respond. Each destination can run independently.

## Maintainer setup

Use [repository Actions secrets](https://github.com/Wareeday/Checkflow/settings/secrets/actions). Never put credentials in source files, issues or workflow inputs.

| Secret | Scope |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | ID of the Cloudflare account that will own the Pages project |
| `CLOUDFLARE_API_TOKEN` | [Cloudflare token](https://dash.cloudflare.com/profile/api-tokens) limited to that account, **Account → Cloudflare Pages → Edit** |
| `VSCE_PAT` | [Microsoft publishing token](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#get-a-personal-access-token) with **Marketplace → Manage** for a publisher member |

Sign in to [Manage publishers](https://marketplace.visualstudio.com/manage) and confirm the publisher ID matches `Wareeday` in `extension/package.json`. Publisher creation and any Microsoft agreements belong to the account owner. Use short-lived tokens and revoke them when no longer needed.

## Release procedure

1. Verify the release locally against its SHA256SUMS. Set the version and the two expected hashes in `.github/checkflow-release.json`. Pushing a change to this file on main starts publication.
2. To retry after adding credentials, select **Run workflow** on main. Choose `pages`, `marketplace` or `both`. Choose a single destination when only one is configured. A missing credential or unverified URL for a requested destination marks the run as failed. Verified links for the other destination are still written.
3. Inspect the summary. The Pages job uses static direct upload and the free pages.dev hostname. Only the sample dashboard and HTTP headers are staged. Imported files stay in the visitor's browser. No repository snapshots, custom domains, Workers or billing changes are involved.
4. If Microsoft is still reviewing a listing, rerun after review. The client skips an already published version. Existing verified links are preserved when publishing one destination.
