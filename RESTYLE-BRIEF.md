# Restyle brief — Vault Ledger

> **New look, same behaviour.** This app is an automated-testing **target** for AegisRunner's
> crawler, which grounds real assertions against its DOM and URLs. You may freely replace the CSS,
> the HTML structure, the templating, and even the framework — but every **contract** in
> "Preserve exactly" below must survive unchanged, or the tests that run against this app break silently.

## What this app is (verbatim from `server.js`)
> VAULT LEDGER — where the answer arrives later.
> 
> The fourth shape, and the one that breaks naive test generation hardest.
> Meridian saves synchronously. Northwind computes. Sentinel authorises. Here,
> an action SUCCEEDS AND THEN IS NOT DONE YET:
> 
>   ASYNC SETTLEMENT   a transfer is accepted as `pending` and only becomes
>                      `posted` after the batch runs. Asserting the outcome
>                      immediately after submitting reads the wrong thing, and
>                      asserting too late misses the pending state entirely.
>   DERIVED BALANCE    an account's balance is the sum of its posted entries.
>                      Nobody types it. It must equal the ledger or the app is
>                      lying about money.
>   FILTERED VIEWS     the ledger paginates and filters. A filter that quietly
>                      drops rows is invisible unless a test knows the total.
> 
> Faults:
>   optimisticlie   the UI shows a transfer accepted that never enters the ledger
>   neverposts      transfers stay pending forever; the batch silently skips them
>   filterdrop      filtering by type omits rows that match
>   balancedrift    the displayed balance ignores the newest posted entry

## Preserve EXACTLY (load-bearing for the crawler)

**Routes** — keep every path + method (paths and `:id` shape are part of the contract):
```
GET  /login
POST /login
GET  /logout
GET  /
GET  /accounts
GET  /accounts/:id
GET  /ledger
GET  /transfer
POST /transfer
GET  /transfer/done
POST /settle
POST /api/reset
```

**Create → detail flow**
- Create form field `name=` attributes (keep these names): `type`, `accountId`, `memo`, `amount`
- On a successful create the server **redirects to the new record's detail URL** (e.g. `/transfer/done?memo=${encodeURIComponent(memo)}&amount=${amount}`) — keep the redirect, not an inline success page.
- The **listing** must render each record's **visible identity** (its ref/name) as a **link to its detail page**.
- A detail URL for a record that does not exist must return **HTTP 404** (not a generic 200).

**Auth** — login form `POST /login` with fields `email` + `password`; session cookie **`vault_session_v1`**; demo creds `treasury@vault.test / vault12345`. Everything except `/login`, `/healthz`, `/api/reset` requires the session.

**Reset + fault injection** — DO NOT remove or rename:
- `POST /api/reset` guarded by request header **`X-Reset-Token`** (default `vault-reset`) → restores seed data.
- `GET /healthz` → `ok`.
- `DEMO_BUGS` env toggles faults: `balancedrift`, `filterdrop`, `optimisticlie`, `neverposts`. Healthy when empty. Keep **every** `BUGS.has("…")` branch and its exact flag name.

## Free to change
The stylesheet / design system, HTML markup + class names, the templating engine, the framework
(Express → Next / Fastify / Astro / Remix / …), and any client-side interactivity — provided the server
still serves the routes above with the **same field names, redirect targets, visible record identities,
404s, auth, `/api/reset`, `/healthz`, and `DEMO_BUGS` toggles**.

## Ship
- Keep a `Dockerfile` that builds a container listening on `PORT` and serving `/healthz`.
- Push to this repo's own remote: `https://github.com/Aegis-Runner/demo-vault.git`.

---
_Auto-generated from `server.js`; if anything here disagrees with the code, the code wins — re-read it._
