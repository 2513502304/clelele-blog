# Cloudflare migration validation

Current deployment status (2026-11-15): the owner has cancelled the Vercel subscription and paused the legacy Vercel deployment. Cloudflare Pages and its Container origin are the authoritative production target. References below to keeping Vercel running describe the earlier migration acceptance, not the current deployment state. Validate and deploy changes against Cloudflare.

Validated on 2026-11-09. Production target: https://clelele-blog.pages.dev/

The native Cloudflare deployment passed public reads, GitHub owner login,
synthetic uploads and cleanup, profile CAS/retry/cache checks, music session
login and actual browser playback. Source configuration now selects the Pages
canonical URL and enables production writes. Cloudflare Pages is the public
primary site. The Vercel deployment and its `vercel.app` domain remain available
long term as a complete secondary deployment. Approximately 2026-11-15 is a
billing review for a possible Pro-to-Hobby downgrade, not a deletion deadline.

## Architecture and deployment

Pages forwards the original Request through its production `BLOG` service
binding to `clelele-blog-container`. The public host, Origin, cookies and streaming
body survive the binding. Pages hides `/_internal/*`.

Astro's standalone Node adapter runs in one basic Cloudflare Container. Native
Sharp and ONNX remain available; HF remains the durable store. The Linux image
runs a real decoding/inference probe and retains model weights. CUDA downloads
are disabled. Maximum replicas remain one; the container sleeps after 20 idle
minutes. No additional subscription was created.

The outer Worker serves static assets and bypasses shared cache for authenticated,
cookie-bearing, range and mutation requests. A separate cached entrypoint
translates existing CDN TTL/tag headers. Authenticated invalidation runs in that
same entrypoint, preserving stale invalidation versus hard purge. Signed public
image redirects retain their explicit TTL; private and login responses are
uncached. Gallery CAS, immutable image identity and pending-deletion rules remain
unchanged.

Use pinned pnpm 9.15.1 and Node 24.x (24.22.1 in the verified Linux build):

- `pnpm build:cloudflare-container` builds the native Node origin.
- `pnpm deploy:cloudflare-container` deploys the container Worker.
- `pnpm deploy:cloudflare-pages` prepares and deploys the small service-binding
  gateway to the existing `clelele-blog` Pages project. It does not copy the
  server bundle or replace the container's static assets.
- Ordinary `pnpm build` retains the Vercel adapter for the long-term secondary
  deployment.
- Workers Builds now tracks `main` after the PR merge, using the container build
  and deploy commands above. Pages' deployment branch `main` selects its own
  environment and does not commit or merge repository code.

The Pages gateway uses Direct Upload through the deployment command above;
its lack of a Pages Git connection is expected and does not mean it is abandoned.
The container Worker has its own Git-connected build pipeline.

Use the pnpm deploy command to pair each Worker with its Docker build. It
passes a public build ID to Wrangler and temporarily writes the same ID to
`.cache/blog-asset-build` for the image build. Do not run two deployments
from the same checkout. During a rollout, the previous container can still
serve gallery HTML that references retiring assets. The Worker returns that
HTML with `private, no-store` until the IDs match. Anonymous gallery pages
then regain their normal tagged edge lifetime and browser revalidation.
Verify both URL spellings (with and without a trailing slash), including
their hashed scripts and styles, after the container has finished rolling
out. Data APIs and signed image redirects keep their independent lifetimes.

`BLOG_READ_ONLY=true` remains an emergency maintenance switch. After acceptance,
briefly restoring it blocked a real user's import with 405. Production writes
were immediately reopened and verified: health reports `readOnly: false`, and an
unauthorized manual-upload request now reaches application auth and returns 401.
The final production source sets the switch to `false`; do not re-enable it while
users are importing.

## Credentials and music storage

New migration credentials are saved only in the user's gitignored
`~/code/Github/clelele-blog/.env.local`, mode 0600. These local names map to the
corresponding unprefixed Cloudflare Worker Secrets:

- `CLOUDFLARE_STYLE_GALLERY_GITHUB_CLIENT_ID`
- `CLOUDFLARE_STYLE_GALLERY_GITHUB_CLIENT_SECRET`
- `CLOUDFLARE_STYLE_GALLERY_GITHUB_REDIRECT_URI`
- `CLOUDFLARE_STYLE_GALLERY_SESSION_SECRET`
- `CLOUDFLARE_BLOG_CACHE_INVALIDATION_TOKEN`

The aliases are not loaded automatically by the application or Wrangler.
Unprefixed local OAuth fields belong to the existing development app and are
preserved. Optional `VERCEL_PRODUCTION_*` fields are local archives, not runtime
bindings. Temporary duplicate credential files were removed.

The existing `clelele-blog-production` GitHub OAuth app now retains both:

- `https://clelele-blog.vercel.app/api/style-gallery/auth/github/callback`
- `https://clelele-blog.pages.dev/api/style-gallery/auth/github/callback`

GitHub confirmed the save; a fresh page load confirmed both persisted callbacks.
The Cloudflare secret is a second secret on that same production app. Vercel's
old secret remains intact; the development app was not changed. The production
app's homepage is now `https://clelele-blog.pages.dev/`. Both callbacks remain
required for the two retained deployments.

Cloudflare uses `music-sessions/cloudflare-validation` in HF. Despite its historical
name, this is now the production Cloudflare music-session prefix and must not be
deleted as temporary data. An initial encrypted Vercel session copy failed
authentication with the locally available encryption key. That unchanged
migration copy was conditionally deleted using its ETag and ciphertext identity,
with the original Vercel object preserved. The user then completed a fresh
NetEase QR login; the new encrypted Cloudflare session is healthy. No cookie
plaintext or secret value was printed or committed.

Worker secret updates affect the container process on its next start. During
migration, the login handler kept returning its old “not configured” response
until the new image/Worker deployment actually started. Application rollout
metadata and instance listings lagged; HTTP behavior established that the new
environment was active.

## Validation

Build and code checks:

- Astro check: 0 errors, 0 warnings, 19 existing hints.
- 219 Gallery tests and 30 Gallery-generation tests passed after the final API
  default changes. Earlier checks also passed 28 Hpoi, 7 cache-policy/bridge and
  153 music/Live2D tests.
- Native Sharp decoding and ONNX inference produced the expected 384-byte
  embedding locally and in the Cloudflare Linux image build.
- The final Linux image `a1e84e4c9ff7da35e0171b27f6a7848813958c8a6ad828fe963b5f52aff8bdde`
  completed build/deployment `4c52a8ab-afca-477c-9910-6d9ca0c7738a`.
  Merge commit `c5f8b0b` has the same tree as the verified head `76b8d4a`.
- Node's former open-ended engine range selected Node 26 on Vercel and broke
  `re2`/NAN installation. Pinning 24.x passed the remote clean-install Vercel
  build for commit `0721371`. The local Vercel trace hit an absent optional
  `@img/sharp-wasm32` package in the existing local install; remote CI verified
  the clean build.
- CodeRabbit completed a full review after PR #81 became ready. Its sole finding,
  silent import-cache invalidation failures, was fixed and the thread resolved;
  nine targeted identity/cache tests passed. The final check was neutral after
  the included hourly review allowance was exhausted.

Public/browser checks:

| Surface | Observed result |
| --- | --- |
| Home, logo, avatar, Gallery HTML/catalog | 200; images loaded and public responses reached edge HIT |
| Gallery browser | 5,613 cards; `#专辑` filtered to 43; first/next lightbox images loaded |
| Anonymous Live2D catalog | 200 MISS then HIT, 1,939,530 bytes, 115 characters / 3,522 costumes |
| Native-inclusive Live2D catalog | 165 characters / 3,783 costumes on an uncached read |
| Live2D widget | Chihaya Anon loaded in Edge |
| GitHub OAuth roundtrip | Returned to Pages without an error; owner profile admin GET returned 200 |
| Session cookie attributes | Pages host only; HttpOnly, Secure, SameSite=Lax; flow cookie removed |
| Gallery cross-origin tag write | 403 even with a valid management token |
| Gallery same-origin wrong-token write | 401 |
| Internal cache endpoint | Anonymous/wrong Bearer 401 on Worker; 404 through Pages; valid synthetic-tag request 204 |
| Synthetic Gallery source upload | 200; public read 200 and exact PNG SHA-256 match; conditional DELETE 204; origin object absent |
| Synthetic inactive profile asset | Native 32×32 dimensions; original active slots preserved; test asset removed |
| Profile deletion recovery | Pending intent was retained after a failed deletion, then completed by retry; original fields/assets/history equal afterward |
| Profile CAS and cache | Stale revision 409; same-content save 200; anonymous public revision refreshed in 35 seconds and ended as HIT |
| Music session | User QR login completed; configured/connected/healthy all true |
| Music playback | Real mouse click produced loadedmetadata and playing, readyState 4, visible pause control and time advancing to 21.72 seconds |
| Phone without VPN | User confirmed the new production domain's homepage and Gallery images work |

The first music track was a 30-second fallback preview. Vercel and Cloudflare
returned the same fallback source for that track. This verifies session health
and working playback, not full-track access for every copyright/region/account
combination. Playback was paused and temporary inspection hooks were removed.

Three warm concurrent health/catalog/avatar requests returned 200 in
0.43–1.55 seconds. This sample does not establish sustained-load capacity. The
earlier HTTP Gallery probe capped its body at 6 MiB; the browser checks above
established actual hydration and image interaction.

Initial Live2D responses contained only bootstrap data; subsequent ordinary
anonymous requests confirmed the complete remote directory without cookies,
cache-busting parameters or forced invalidation. Initial browser DOM clicks were
rejected for lacking user activation; the accepted playback check used a real
mouse click. Python's default user agent received 403, while the explicit
acceptance user agent and browser worked.

No real Gallery cards were created, merged, overwritten or deleted during
acceptance. Synthetic objects were cleaned and profile content/active assets
were preserved. Actual active-card metadata publication was covered by existing
logic tests rather than a production-record mutation.

## Domain integrations

The existing Umami website ID records visits from both domains. Its dashboard
Domain metadata was saved and confirmed after a fresh load as
`clelele-blog.pages.dev`; the website name and ID were preserved and no history
was cleared. Giscus uses pathname mapping and reuses the existing discussions
across both domains.

Pages `/rss.xml`, `/en/rss.xml`, `/ja/rss.xml`, the sitemap index and child sitemap,
and `robots.txt` returned 200. Their XML contained no old Vercel hostname; RSS
GUIDs remain slug or locale-prefixed slug identities. The retained Vercel root,
`/hpoi/` and `/rss.xml` also returned 200; its RSS item links already point to Pages.

## Cleanup and long-term operation

The superseded Workers-only preview could not load Sharp's native addon. Its
Pages project and Worker, both named `clelele-blog-preview`, were deleted and
absence was read back. Neither had exclusive storage data. The source no longer
offers their deployment commands or adapter; the gateway helper targets only the
existing production Pages project.

The production gateway was redeployed from the final helper as Pages deployment
`bc084053` with its existing production service binding. No static blog files or
server bundle are duplicated in Pages.

Keep both production deployments, both domains and both GitHub OAuth callbacks.
Cloudflare remains the canonical URL and public entry point; Vercel continues to
serve its site with expected lower traffic, rather than becoming a site-wide
redirect. No deletion is scheduled for 2026-11-15.

Review Cloudflare usage and the Vercel bill around that date. A future Pro-to-Hobby
change is a separate, explicit billing action; stopping payment is not the
downgrade procedure. Vercel supports retaining projects when downgrading, but
this migration has not fully audited whether every blog feature fits Hobby's
limits without changes. Check eligibility and resource limits before changing
the plan. The user confirmed the Pages home and Gallery images on a phone with
VPN disabled; continue observing both deployments.

References: [container environment variables and secrets](https://developers.cloudflare.com/containers/examples/env-vars-and-secrets/),
[entrypoint cache invalidation](https://developers.cloudflare.com/workers/cache/purge/),
[Pages service bindings](https://developers.cloudflare.com/pages/functions/bindings/),
[Vercel Node version selection](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions),
and [Vercel's Pro-to-Hobby procedure](https://vercel.com/docs/plans/pro-plan#downgrading-to-hobby).
