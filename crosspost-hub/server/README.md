# CrossPost Hub Server

This backend handles OAuth callbacks and live publishing attempts for CrossPost Hub.

## Run locally

```bash
cp .env.example .env
npm install
npm start
```

Open `http://localhost:8080/api/health` to confirm it is running.

## OAuth callback URLs

Use these callback URLs in marketplace developer dashboards:

- eBay: whatever redirect/RuName URL you configure as `EBAY_REDIRECT_URI`.
- Etsy: `https://your-backend.example.com/api/auth/etsy/callback`
- Shopify: `https://your-backend.example.com/api/auth/shopify/callback`

## API endpoints

- `GET /api/health` - server status.
- `GET /api/marketplaces` - connection status summary.
- `GET /api/auth/ebay/start` - start eBay OAuth.
- `GET /api/auth/etsy/start` - start Etsy OAuth PKCE.
- `GET /api/auth/shopify/start?shop=your-shop.myshopify.com` - start Shopify OAuth.
- `POST /api/listings/publish` - publish a universal listing to selected API platforms.

## Notes

The sample token store is `token-store.json`, encrypted with `TOKEN_ENCRYPTION_KEY`. This is acceptable for local testing but not enough for production multi-user SaaS. Use a database and store tokens per authenticated user.
