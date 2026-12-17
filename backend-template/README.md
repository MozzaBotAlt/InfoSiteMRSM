# Backend starter

This folder contains the API contract, schema, and bootstrap scripts for the
static signage frontend. The live API and owner control plane are integrated
into the GAPIM Express service on Render; do not deploy this folder as a
separate API service for the current MRSM frontend. It uses PostgreSQL, bcrypt,
and HS256 JWTs.

## Render configuration

Configure these variables on the existing GAPIM Render service:

- `DATABASE_URL` — the PostgreSQL connection string used by the GAPIM service.
- `JWT_SECRET` — at least 32 random characters; keep it private.
- `FRONTEND_ORIGINS` — comma-separated exact frontend origins, including
  `https://infositemrsm.vercel.app` and any local development origin.

The server creates the tenant and control-plane schemas during startup. The frontend's public
`api-config.js` should contain:

```js
window.SIGNAGE_API_BASE = 'https://gapim.onrender.com/infositemrsm/';
```

To provision the initial owner, run `node scripts/provision-owner.mjs` once
from this folder after the live migration has deployed. Execute the printed
`INSERT` against the Render PostgreSQL database and securely save the one-time
master code. Do not rerun the script to rotate it; use `/control/`.

To provision a client outside the console, run
`node scripts/provision-client.mjs lgk /clients/lgk/`, execute its printed
`INSERT`, then securely share the one-time code. The database receives bcrypt
hashes; never put plaintext codes or database credentials in frontend files.

The frontend API uses the following routes:

- `POST /infositemrsm/api/auth-code` — `{ "code": "..." }` returns
  a display-only `{ clientKey, folderPath, token }`; returns 401 for a wrong
  code.
- `POST /infositemrsm/api/manager/auth-code` — issues a tenant-scoped content
  manager token using that tenant's client access code.
- `POST /infositemrsm/api/admin/auth-code` — issues an owner token using the
  separate owner master code.
- `GET /infositemrsm/api/session` — validates a bearer token and confirms the
  tenant is active and its token version is current.
- `GET /infositemrsm/api/data` — returns the authenticated tenant's feed.
- `PUT` or `POST /infositemrsm/api/data` — replaces the authenticated
  manager's tenant feed; display tokens are read-only.
- `POST /infositemrsm/api/heartbeat` — accepts an anonymous random device ID
  from an active display.
- `/infositemrsm/api/admin/*` — owner-only tenant registration, listing,
  credential rotation, status changes, confirmed deletion, master-code
  rotation, and audit history.

Protected browser requests use `Authorization: Bearer <token>`. Sign-in
requests send the entered code over HTTPS and do not persist it. CORS allows
only origins listed in `FRONTEND_ORIGINS`; no cookie or database credential is
sent to the frontend. The feed table stores one JSON document per tenant,
matching the current MRSM editor's existing read/write contract. Every query
is scoped using the client key verified from the signed token.

## Local testing

For standalone handler development only, copy `.env.example` to `.env`, set the
three variables above, and run:

```sh
npm install
npx vercel dev
```

The frontend can be served separately from the repository root. Add its exact
local origin to `FRONTEND_ORIGINS` and set `api-config.js` to the local backend
base ending in `/infositemrsm/` (for example,
`http://localhost:8080/infositemrsm/`). Never commit `.env` or paste
`DATABASE_URL` / `JWT_SECRET` into frontend files.

## Existing feed migration

A new tenant database starts with an empty feed; data is not transferred
automatically from the legacy service. Export the existing JSON feed, provision
the `lgk` client, authenticate through the frontend gateway, then submit the
feed to `PUT /infositemrsm/api/data` with the returned bearer token. This
preserves the existing slides, events, and settings shape.

## Control plane

The repeatable `002_control_plane.sql` migration adds client status and token
versions, an owner credential hash, five-minute device heartbeats, and an
append-only audit table that does not reference client rows. Suspension,
termination, and code rotation revoke outstanding tokens immediately.
Permanent deletion removes the tenant and feed but not audit history.

Client manager access deliberately reuses the client's display code. Anyone
who has that code can edit that client's content, but cannot access owner
lifecycle endpoints or another tenant's feed. The owner code is separate.
Owner and manager JWTs are stored in browser `sessionStorage`; plaintext codes
are shown only once and are never saved in browser or database.

The standalone Vercel handlers are a local-development contract, not the
production owner API. Deploy the integrated GAPIM Express service for the
owner console and its rate-limited lifecycle routes.

## Tenant and page security

`client_apps.access_code` contains a bcrypt hash. Authentication compares
against the stored hashes; plaintext codes are never stored. Tenant feed
records reference `client_apps(client_key)` with `ON DELETE CASCADE`.

The static frontend guard is only a usability check and cannot make static
folders private. The API does enforce tenant isolation. If client HTML/CSS/JS
must also be inaccessible by direct URL, deliver those files through an
authenticated server-side host or middleware in the frontend deployment.
Device heartbeats store only a random browser-install ID and timestamp. The
owner console displays counts for the last five minutes; device names, user
agents, and IP addresses are not included in telemetry or audit records.
