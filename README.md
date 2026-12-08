# Shop.in — QR menu & WhatsApp ordering for small shops

A mobile-first web app for small Indian shops. Each shop gets a QR code and a storefront
link where customers browse the menu, place a cash order, and send it to the shop on
WhatsApp. Owners manage items, orders and settings from their phone. A super admin invites
shops and resets PINs.

- **React + Vite + TypeScript + Tailwind CSS**
- **Supabase** for Postgres, Auth, Storage and Edge Functions
- **GitHub Pages** hosting, deployed by GitHub Actions
- Hash routing, so QR links and refreshes work on a static host

## Who uses it

| Role | Entry point | Login |
| --- | --- | --- |
| Super admin | `/#/admin` | Email + strong password |
| Shop owner | `/#/login` | Username + 6-digit PIN |
| Customer | `/#/shop/<slug>` | No login |

## What is built

**Super admin portal** — invite a shop (name, username, PIN, WhatsApp number with `+91`
default), which creates the owner account, the shop, the storefront slug and its QR in one
all-or-nothing step. Then send the invite on WhatsApp with the login link, username, PIN and
storefront link. Shop list with search, edit, reset PIN, suspend/reactivate, view QR.
Renaming a shop never changes its link or QR.

**Owner console** — items (add/edit/delete, photos from camera or gallery, resized to 800px
and compressed to WebP, availability toggle), orders (newest first, refresh every 10 s,
status flow New → Accepted → Ready → Completed / Cancelled, call and WhatsApp buttons),
settings (name, logo, WhatsApp number, address, open/closed, delivery and fee, minimum order,
change PIN), QR poster (download and print).

**Storefront** — shop name, logo and open/closed state; available items grouped by category
with photo or emoji; cart saved on the device; checkout with name, mobile, pickup/delivery,
address and note; cash payment; confirmation with order number and a **Send on WhatsApp**
button that opens `wa.me/<shop number>` with the full order prefilled.

## How login security works

- Public sign-up is disabled. Owners never have real email addresses: each username maps to
  an internal address `username@owners.shopin.app`.
- The Supabase Auth password is `HMAC-SHA256(PIN_HMAC_SECRET, permanent_id + ":" + PIN)`.
  The secret and the permanent ID live only on the server, so the PIN alone cannot be used
  against the Auth API. The PIN itself is never stored.
- Five wrong PINs lock that username for 15 minutes (counted in `owner_accounts`).
- All owner and admin auth goes through the `owner-login`, `owner-change-pin` and `admin`
  Edge Functions. `admin` re-checks `super_admins` on every call.
- Forgot PIN → the admin sets a new one from the portal.

## Row Level Security

Every table has RLS. Summary of what the tests below confirm:

- Public visitors read shop details and **available** items only — never orders, customers,
  owner accounts, or anything belonging to a suspended shop.
- An owner sees and edits only their own shop, items and orders, and only while their shop is
  not suspended.
- Owners can change an order's `status` only: `update (status, updated_at)` is the only
  column privilege granted, so totals and customer data cannot be rewritten.
- Orders are written by the `create_order()` Postgres function only, which reads prices from
  the database, recomputes the total, enforces open/suspended state, minimum order, delivery
  availability, and rate-limits by IP (5 orders per 10 minutes per connection, 60 per shop).
- Storage: photos go to the public `shop-photos` bucket, and an owner may only write inside
  their own `shop_id/` folder.

## Data safety

Shop data cannot be destroyed by a careless statement. Enforced in
`supabase/migrations/0007_data_safety.sql` and documented in
[docs/DATA-SAFETY.md](docs/DATA-SAFETY.md):

- Deleting an `auth.users` row whose user still owns a shop **fails** — the cascade into
  `shops` is gone (`ON DELETE RESTRICT`). A shop must be deleted on purpose, first.
- A single `DELETE` statement may not remove a shop at all, nor more than one row from
  `shop_items`, `orders`, `order_items` or `owner_accounts`. It aborts with a
  `SAFETY GUARD` error unless the session opts in with `set local app.allow_destructive = 'on';`.
- `pg_cron` takes a nightly snapshot of all shop data into `public.data_snapshots`
  (01:00 IST, 30-day retention), readable only by the service role.

## Repository layout

```
src/
  lib/            config, supabase client, edge-function calls, cart, image, QR, WhatsApp helpers
  components/     UI primitives and the QR panel
  pages/          Home, OwnerLogin, OwnerApp (tabs), Storefront
  pages/owner/    Items, Orders, Settings, QR
  pages/admin/    AdminPortal, AdminLogin, InviteShopModal, ShopCard
  owner/          shop context
supabase/
  migrations/     schema, RLS, create_order(), storage policies
  functions/      owner-login, owner-change-pin, admin
scripts/
  create-admin.mjs   one-time super admin creation
docs/
  DATA-SAFETY.md     delete rules, snapshot and restore procedure
hosting.config.ts    the only place with a host name / base path
.github/workflows/deploy.yml
```

## Setup

### 1. Environment variables

Copy `.env.example` to `.env.local` for local work. These are the only variables:

| Name | Where | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | frontend / Actions | Project URL |
| `VITE_SUPABASE_ANON_KEY` | frontend / Actions | Public anon key (safe to ship; RLS protects data) |
| `SUPABASE_SERVICE_ROLE_KEY` | local only | Used by `scripts/create-admin.mjs`. Never commit, never ship. |
| `PIN_HMAC_SECRET` | Supabase Edge Function secrets | Server-only HMAC key for deriving auth passwords |

`src/lib/config.ts` already contains the current project URL and anon key as fallbacks, so the
app builds without any environment variables. Override them for another project.

### 2. Database

Migrations live in `supabase/migrations/` and are already applied to project
`mdcvdtusvczycyyqpmyp`. To apply them to a fresh project:

```bash
supabase link --project-ref <ref>
supabase db push
```

### 3. Edge Functions

```bash
supabase functions deploy owner-login --no-verify-jwt
supabase functions deploy owner-change-pin
supabase functions deploy admin
supabase secrets set PIN_HMAC_SECRET="$(openssl rand -hex 32)" --project-ref <ref>
```

The functions import the client as `npm:@supabase/supabase-js@2`. Do not switch that to an
`https://esm.sh/...` import: on this runtime such imports fail to boot and every request
(including the CORS preflight) returns `503 BOOT_ERROR`, so no login works.

Warning: changing `PIN_HMAC_SECRET` after shops exist invalidates every owner PIN. Reset the
PINs afterwards, or keep the secret fixed.

### 4. Super admin

```bash
npm run admin you@example.com 'a-strong-password-of-12+-chars'
```

This creates the Auth user and adds it to `super_admins`. It is the only thing that needs the
service-role key. Re-running it updates the password.

### 5. Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build
```

## Deploy to GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds and publishes on every push to `main`.

One-time setup in GitHub:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
2. Optional: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as repository secrets if you
   point the app at a different project (`Settings → Secrets and variables → Actions`).
3. Push to `main`; the site appears at `https://ranadheerare.github.io/shop.in/`.

All host-specific values (`basePath`, `publicUrl`) are in `hosting.config.ts`. To move to a
custom domain or another host, change them there and rebuild.

## Live deployment

https://ranadheerare.github.io/shop.in/ — deployed by the `Deploy to GitHub Pages` workflow
(build and deploy jobs both green). Storefront links look like
`https://ranadheerare.github.io/shop.in/#/shop/<slug>`.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| Page is blank but the tab title is right | The bundle never ran. Check whether it was built with an empty `VITE_SUPABASE_URL`: Vite bakes `''`, and `'' ?? fallback` does not fall back. | Fixed in `src/lib/config.ts`; the console showed `supabaseUrl is required` |
| Any Edge Function returns `503 {"code":"BOOT_ERROR"}` | The runtime could not start the function, usually a non-`npm:` import | Use `npm:@supabase/supabase-js@2` |
| "Wrong username or PIN" although the PIN is right | Username locked after 5 wrong attempts, or the shop is suspended | Wait 15 minutes, or use admin **Reset PIN**; reactivate a suspended shop |
| Deploy job fails on a feature branch | GitHub Pages only deploys from the default branch | Merge to `main` |
| `permission denied for table orders` when accepting an order | A table-level `revoke update on orders` also removes the column-level grant owners need | Grant `update (status, updated_at)` back — see migration `0005` |

## Verification checklist

**End-to-end run against the deployed app** (headless Chromium → live site → Supabase →
Edge Functions, with a throwaway account that was deleted afterwards):

| Step | Result |
| --- | --- |
| Live URL renders | ✅ home, `#/admin`, and an unknown `#/shop/…` all mount |
| Admin email + password login | ✅ `200`, session issued |
| `admin` list_shops / invite_shop | ✅ `200`, shop created with a fresh slug |
| Owner login with the issued PIN | ✅ `200` session; wrong PIN `401` with attempts left |
| Owner adds an item | ✅ `201` |
| Customer order with a forged ₹1 price | ✅ stored ₹55 × 2 = ₹110 from the database |
| Owner sees the order | ✅ `#1003`, ₹110, status `new` |
| Owner moves the order to Accepted | ✅ `update (status)` granted; `update (total)` still denied |
| Owner changes PIN | ✅ old PIN `401`, new PIN `200` |
| Admin suspends the shop | ✅ `is_suspended: true` |
| CORS from the GitHub Pages origin | ✅ preflight `200`, `access-control-allow-origin: *` |

Database-level security checks:

| Check | Result |
| --- | --- |
| Visitor can read shop details and available items | ✅ 3 of 4 items visible; hidden item and suspended shops' items excluded |
| Visitor cannot read orders / customer data | ✅ `permission denied for table orders` |
| Owner A cannot change owner B's item | ✅ 0 rows updated, price unchanged |
| Owner B sees no orders from shop A | ✅ 0 rows |
| Owner cannot read `owner_accounts` | ✅ `permission denied` |
| Owner cannot suspend/reactivate their own shop | ✅ `permission denied` for `is_suspended` |
| Owner can rename shop, link stays the same | ✅ name changed, slug unchanged |
| Forged prices ignored | ✅ sent ₹1 prices, stored ₹60 and ₹20, total recomputed to ₹190 |
| Duplicate item lines merged | ✅ sent twice, stored once with quantity 2 |
| Item from another shop rejected | ✅ `item_not_found` |
| Minimum order enforced | ✅ `min_order_not_met:50.00` |
| Closed shop / suspended shop cannot take orders | ✅ `shop_closed` / `shop_suspended` |
| Suspended owner can no longer edit | ✅ item price unchanged |
| Rate limit | ✅ `rate_limited` after 5 orders in 10 minutes |
| Admin functions reject non-admins | ✅ `admin` returns `not_admin` unless the caller is in `super_admins` |

Manual flows to try in the browser:

1. `/#/admin` → sign in → invite a shop → send the WhatsApp invite.
2. Open the storefront link, add items, place an order, tap **Send on WhatsApp**.
3. `/#/login` with the new username/PIN → see the order appear within 10 seconds → move it
   through the statuses.
4. Settings → change PIN → sign out → sign in with the new PIN.
5. Five wrong PINs → locked for 15 minutes; admin reset unlocks it.

## Out of scope

Online payments, stock counts, staff accounts, branches, customer accounts, reports,
subscriptions, WhatsApp Business API.
