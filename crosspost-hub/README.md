# CrossPost Hub

CrossPost Hub is a deploy-ready starter website for resellers who want to enter item details once, then publish through official marketplace APIs or export CSV templates for manual/bulk-upload marketplaces.

## What is included

- `frontend/` - a polished static website you can open directly or host on Netlify, Vercel, Cloudflare Pages, or any static host.
- `server/` - a Node/Express backend for OAuth sign-in and live marketplace publishing adapters.
- `docs/API_NOTES.md` - implementation notes and marketplace caveats.

## Fast demo

Open `frontend/index.html` in your browser. Demo mode is enabled by default.

You can:

1. Connect demo marketplaces.
2. Fill a universal listing.
3. Select destinations.
4. Save, queue, demo-publish, or export CSV templates.
5. Manage local inventory from the Inventory tab.

The demo stores data in your browser only.

## Make it live

A real cross-listing website needs both pieces:

1. Host the frontend on a static host.
2. Deploy the backend on a server host.
3. Add official developer credentials to the backend environment.
4. Paste the backend URL into the frontend Settings tab.
5. Turn off Demo mode.

Suggested hosting split:

- Frontend: Netlify, Vercel, Cloudflare Pages, S3, or any static file host.
- Backend: Render, Railway, Fly.io, DigitalOcean App Platform, Heroku-compatible platforms, or a VPS.

## Backend setup

```bash
cd server
cp .env.example .env
npm install
npm start
```

Then configure your `.env` with the required OAuth credentials.

## Marketplace credential model

Do not collect user marketplace passwords.

Use:

- OAuth for eBay, Etsy, and Shopify.
- Partner-approved API keys for Depop if you receive access.
- CSV/manual workflows for marketplaces where you do not have an approved listing API.

## Important production work still required

This is a starter build. Before handling real customer data or real sales, add:

- Your own user login for this website.
- A production database instead of the sample JSON token store.
- Server-side image hosting and image upload handling.
- Token refresh logic for OAuth providers.
- Order webhooks and automatic delisting.
- Audit logs and per-user account isolation.
- Marketplace-specific validation for categories, policies, shipping, prohibited items, and item condition.

## Files to deploy

For a quick static demo, deploy only `frontend/`.

For live OAuth and publishing, deploy `server/` too and set `FRONTEND_ORIGIN` to the frontend URL.
