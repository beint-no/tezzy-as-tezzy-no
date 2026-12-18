# tezzy-as storefront

This client repository builds and deploys independently. Keep the Worker name,
runtime bindings, repository visibility and provisioning access intact.
Keep `REAI_SITE_CREDENTIAL` on the server and all secrets and private data outside Git.
ReAI owns the catalog and checkout.

Work in a dedicated worktree, open a PR and squash merge after review.
Maintain merchant copy in `src/store-content.js` and styling in `public/styles.css`.
Use `npm run sync:sdk` to refresh the shared code from `beint-no/reai-site`.
Review the diff and run `npm run check` and a Wrangler dry run before merging.

The storefront includes collections, catalog search/filter/sort from backend data,
variant prices and stock, image galleries, a cart drawer and full cart page,
hosted checkout, newsletter consent, language/market selection and information
pages. ReAI owns catalog data; store-content.js owns approved business copy.
A checkout return alone never proves payment and does not clear the cart.
Mobile filters keep a draft until Apply; Cancel/Escape discard it. Cart quantities
update automatically, including removal at zero and undo of the last removed line.
Catalog product links retain a validated local return path with filters, sort,
market/language and a product anchor. Product search matches SKU and options on
the same variant; language switches never rewrite content or education links.

Newsletter signup is enabled by default and records explicit consent. Welcome
emails require a configured ReAI flow. stockNotificationsEnabled defaults to
false; enable only with an active back-in-stock flow and approved privacy text.
Stock alerts require separate consent and never subscribe someone to a newsletter.

## GitHub Actions

A push to `main`, including a squash merge, builds the storefront and requests
production deployment through ReAI. Run `npm run check` before merging.
Use the manual deploy workflow only when a rebuild is needed.
Dispatch PR previews manually with the PR number. Run the preview workflow
again to refresh a preview or to remove it after closing the PR. The trusted
controller holds the credentials. Previews are read-only and noindex.

## Direct Cloudflare commands

These commands run from this repository and do not use GitHub Actions. Install
with npm ci first. Authenticate using npm exec --yes --package=wrangler@4.176.0
-- wrangler login, or your CLOUDFLARE_API_TOKEN. Select the account with
CLOUDFLARE_ACCOUNT_ID. Existing Worker secrets and domain configuration are retained.

```sh
npm run deploy:local -- --dry-run
npm run deploy:local
npm run preview:deploy -- design
npm run preview:remove -- design
```

Deployment and preview creation run the relevant existing checks. --dry-run builds
without publishing. Multi-site repositories require a site name; available names
are in tools/worker-sites.json. Previews use a separate local- namespace, block
writes and carry noindex. Removing one leaves manually dispatched PR previews intact.

Catalog previews additionally need a PREVIEW Site credential with only site:read,
commerce:catalog:read and commerce:availability:read. Set
REAI_PREVIEW_CREDENTIAL_FILE to a token file outside Git, or provide
REAI_PREVIEW_CREDENTIAL in your local environment. Never use the live Site token
for a preview or commit a credential. Obtain the read-only credential through
ReAI Site credential management.
