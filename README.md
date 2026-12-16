# InfoSiteMRSM

Static, multi-client digital-signage frontend. The frontend is deployed from the
repository root. Its tenant API is served by the existing GAPIM backend on
Render; [`backend-template/`](backend-template/README.md) contains its tenant
schema, handlers, and client-provisioning script.

## Frontend structure

- `index.html` — intro-first access-code gateway and PWA entry point, with
  MozzaBot-linked SEO metadata.
- `robots.txt`, `sitemap.xml` — expose only the public gateway to search
  engines; client display paths are excluded.
- `offline.html`, `sw.js`, `manifest.webmanifest` — cached offline fallback and
  installable gateway shell. Tenant feeds and client pages are never cached.
- `clients/lgk/` — existing MRSM Langkawi display, admin, prayer, and media
  pages. Its existing CSS/layout and widgets are retained.
- `clients/client-template/` — generic client starter.
- `client-guard.js` — browser session/client-key check used by client pages.
- `client-controls.js` — press `0` five times within three seconds to unpair.
- `api-config.js` — public API origin setting; it contains no credentials.

## Point the frontend at the backend

`api-config.js` points to the deployed GAPIM backend and its InfoSiteMRSM path
prefix:

```js
window.SIGNAGE_API_BASE = 'https://gapim.onrender.com/infositemrsm/';
```

The gateway and client pages use this base for `/api/auth-code`,
`/api/session`, and `/api/data`, producing requests under
`https://gapim.onrender.com/infositemrsm/api/`. Leave the base empty only when a
same-origin reverse proxy is configured. This value is public and must never
contain a database URL, JWT secret, or other credential.

The MRSM LGK client uses `/infositemrsm/api/data` for the existing JSON feed
contract. A new backend database starts with an empty feed. Export the current
feed from the legacy service and import it into the `lgk` tenant after
provisioning; a database change does not transfer the feed automatically.

## Local frontend testing

Serve the repository root over HTTP(S), not `file://`, so the service worker,
browser storage, and YouTube embeds behave correctly. For example:

```sh
npx vercel dev
```

Configure `api-config.js` to point to a running backend and add the local
frontend origin to that backend's `FRONTEND_ORIGINS`. The frontend alone has no
local database or API implementation.

## Deployment and security notes

Deploy this repository root as the static Vercel frontend. The tenant API runs
in the existing GAPIM Render service at
`https://gapim.onrender.com/infositemrsm/api/`; do not deploy the template as a
second API service. On Render, configure `DATABASE_URL`, `JWT_SECRET` (at least
32 characters), and `FRONTEND_ORIGINS` with the exact frontend origin
`https://infositemrsm.vercel.app` (plus any local development origin). The
server initializes the tenant schema on startup. Do not add backend secrets to
frontend environment variables or browser files.

The backend verifies signed bearer tokens and derives `client_key` from the
verified token for every data query. Browser guards are not a security boundary:
static hosting makes all HTML, CSS, JS, and media files publicly fetchable by
URL. Tenant records remain isolated by the backend, but truly private client
folders require protected page delivery (for example, server-side middleware or
an authenticated static-content host), not a frontend-only deployment.

The backend template uses `client_apps.access_code` for a bcrypt hash, not the
plain access code. `admin_password_hash` is provisioned for a future dedicated
admin login; the current frontend admin page uses the client's signage access
token and does not yet have a separate admin sign-in flow.
