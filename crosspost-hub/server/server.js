import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import session from 'express-session';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STORE_FILE = path.join(__dirname, 'token-store.json');

const app = express();
const PORT = Number(process.env.PORT || 8080);
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || '*';
const APP_BASE_URL = (process.env.APP_BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');

app.use(cors({ origin: FRONTEND_ORIGIN === '*' ? true : FRONTEND_ORIGIN, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  name: 'crosspost.sid',
  secret: process.env.SESSION_SECRET || 'dev-only-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: APP_BASE_URL.startsWith('https://')
  }
}));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, app: 'CrossPost Hub backend', baseUrl: APP_BASE_URL });
});

app.get('/api/marketplaces', (req, res) => {
  const store = loadStore();
  res.json({
    ebay: Boolean(store.ebay),
    etsy: Boolean(store.etsy),
    shopify: Object.keys(store).filter((key) => key.startsWith('shopify:')).map((key) => key.replace('shopify:', '')),
    depop: Boolean(process.env.DEPOP_API_KEY)
  });
});

app.get('/api/auth/ebay/start', (req, res) => {
  requireEnv(['EBAY_CLIENT_ID', 'EBAY_REDIRECT_URI']);
  const state = randomString(32);
  req.session.ebayState = state;
  const scopes = [
    'https://api.ebay.com/oauth/api_scope/sell.inventory',
    'https://api.ebay.com/oauth/api_scope/sell.account',
    'https://api.ebay.com/oauth/api_scope/sell.fulfillment'
  ];
  const url = new URL(ebayAuthBase());
  url.searchParams.set('client_id', process.env.EBAY_CLIENT_ID);
  url.searchParams.set('redirect_uri', process.env.EBAY_REDIRECT_URI);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', scopes.join(' '));
  url.searchParams.set('state', state);
  res.redirect(url.toString());
});

app.get('/api/auth/ebay/callback', async (req, res, next) => {
  try {
    const { code, state } = req.query;
    if (!code || state !== req.session.ebayState) return res.status(400).send('Invalid eBay OAuth callback state.');
    const token = await postForm(ebayTokenUrl(), {
      grant_type: 'authorization_code',
      code,
      redirect_uri: process.env.EBAY_REDIRECT_URI
    }, {
      Authorization: `Basic ${Buffer.from(`${process.env.EBAY_CLIENT_ID}:${process.env.EBAY_CLIENT_SECRET}`).toString('base64')}`
    });
    saveToken('ebay', token);
    addTokenMeta('ebay', { connectedAt: new Date().toISOString() });
    res.send(successPage('eBay connected. You can close this tab and return to CrossPost Hub.'));
  } catch (error) {
    next(error);
  }
});

app.get('/api/auth/etsy/start', (req, res) => {
  requireEnv(['ETSY_CLIENT_ID', 'ETSY_REDIRECT_URI']);
  const state = randomString(32);
  const codeVerifier = randomString(64);
  req.session.etsyState = state;
  req.session.etsyVerifier = codeVerifier;
  const url = new URL('https://www.etsy.com/oauth/connect');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', process.env.ETSY_CLIENT_ID);
  url.searchParams.set('redirect_uri', process.env.ETSY_REDIRECT_URI);
  url.searchParams.set('scope', 'listings_r listings_w shops_r shops_w');
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', sha256Base64Url(codeVerifier));
  url.searchParams.set('code_challenge_method', 'S256');
  res.redirect(url.toString());
});

app.get('/api/auth/etsy/callback', async (req, res, next) => {
  try {
    const { code, state } = req.query;
    if (!code || state !== req.session.etsyState) return res.status(400).send('Invalid Etsy OAuth callback state.');
    const token = await postForm('https://api.etsy.com/v3/public/oauth/token', {
      grant_type: 'authorization_code',
      client_id: process.env.ETSY_CLIENT_ID,
      redirect_uri: process.env.ETSY_REDIRECT_URI,
      code,
      code_verifier: req.session.etsyVerifier
    });
    saveToken('etsy', token);
    addTokenMeta('etsy', { connectedAt: new Date().toISOString() });
    res.send(successPage('Etsy connected. You can close this tab and return to CrossPost Hub.'));
  } catch (error) {
    next(error);
  }
});

app.get('/api/auth/shopify/start', (req, res) => {
  requireEnv(['SHOPIFY_CLIENT_ID', 'SHOPIFY_REDIRECT_URI']);
  const shop = normalizeShop(req.query.shop);
  if (!shop) return res.status(400).send('Missing or invalid shop domain. Use your-shop.myshopify.com.');
  const state = randomString(32);
  req.session.shopifyState = state;
  req.session.shopifyShop = shop;
  const scopes = process.env.SHOPIFY_SCOPES || 'write_products,read_products';
  const url = new URL(`https://${shop}/admin/oauth/authorize`);
  url.searchParams.set('client_id', process.env.SHOPIFY_CLIENT_ID);
  url.searchParams.set('scope', scopes);
  url.searchParams.set('redirect_uri', process.env.SHOPIFY_REDIRECT_URI);
  url.searchParams.set('state', state);
  res.redirect(url.toString());
});

app.get('/api/auth/shopify/callback', async (req, res, next) => {
  try {
    const { code, state, shop, hmac } = req.query;
    const normalizedShop = normalizeShop(shop);
    if (!code || state !== req.session.shopifyState || normalizedShop !== req.session.shopifyShop) {
      return res.status(400).send('Invalid Shopify OAuth callback state.');
    }
    if (!validShopifyHmac(req.query, process.env.SHOPIFY_CLIENT_SECRET)) {
      return res.status(400).send('Invalid Shopify HMAC.');
    }
    const token = await postJson(`https://${normalizedShop}/admin/oauth/access_token`, {
      client_id: process.env.SHOPIFY_CLIENT_ID,
      client_secret: process.env.SHOPIFY_CLIENT_SECRET,
      code
    });
    saveToken(`shopify:${normalizedShop}`, token);
    addTokenMeta(`shopify:${normalizedShop}`, { connectedAt: new Date().toISOString(), shop: normalizedShop });
    res.send(successPage(`Shopify store ${escapeHtml(normalizedShop)} connected. You can close this tab and return to CrossPost Hub.`));
  } catch (error) {
    next(error);
  }
});

app.post('/api/listings/publish', async (req, res) => {
  const listing = req.body.listing || {};
  const platforms = Array.isArray(req.body.platforms) ? req.body.platforms : [];
  const statuses = {};

  for (const platform of platforms) {
    try {
      if (platform === 'ebay') statuses.ebay = await publishToEbay(listing);
      else if (platform === 'etsy') statuses.etsy = await publishToEtsy(listing);
      else if (platform === 'shopify') statuses.shopify = await publishToShopify(listing);
      else if (platform === 'depop') statuses.depop = await publishToDepop(listing);
      else statuses[platform] = { status: 'manual-export', message: 'No live adapter configured for this platform.' };
    } catch (error) {
      statuses[platform] = { status: 'error', message: error.message };
    }
  }

  res.json({ statuses });
});

async function publishToEbay(listing) {
  const token = getToken('ebay');
  if (!token?.access_token) return { status: 'needs_connect', message: 'Connect eBay first.' };
  const required = ['sku', 'title', 'description', 'price', 'quantity', 'ebayCategoryId', 'ebayMerchantLocationKey'];
  assertFields(listing, required, 'eBay');

  const [paymentPolicyId, returnPolicyId, fulfillmentPolicyId] = String(listing.ebayPolicyIds || '').split(':').map((part) => part.trim());
  if (!paymentPolicyId || !returnPolicyId || !fulfillmentPolicyId) {
    throw new Error('eBay requires policy IDs formatted as payment:return:fulfillment.');
  }

  const headers = {
    Authorization: `Bearer ${token.access_token}`,
    'Content-Type': 'application/json',
    'Content-Language': 'en-US'
  };
  const root = ebayApiBase();
  const sku = encodeURIComponent(listing.sku);

  await requestJson(`${root}/sell/inventory/v1/inventory_item/${sku}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      availability: { shipToLocationAvailability: { quantity: Number(listing.quantity || 1) } },
      condition: mapEbayCondition(listing.condition),
      product: {
        title: listing.title,
        description: listing.description,
        brand: listing.brand || undefined,
        mpn: listing.sku,
        imageUrls: Array.isArray(listing.imageUrls) ? listing.imageUrls : []
      }
    })
  });

  const offer = await requestJson(`${root}/sell/inventory/v1/offer`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      sku: listing.sku,
      marketplaceId: process.env.EBAY_MARKETPLACE_ID || 'EBAY_US',
      format: 'FIXED_PRICE',
      availableQuantity: Number(listing.quantity || 1),
      categoryId: listing.ebayCategoryId,
      listingDescription: listing.description,
      merchantLocationKey: listing.ebayMerchantLocationKey,
      pricingSummary: {
        price: { value: String(listing.price), currency: listing.currency || 'USD' }
      },
      listingPolicies: { paymentPolicyId, returnPolicyId, fulfillmentPolicyId }
    })
  });

  const publish = await requestJson(`${root}/sell/inventory/v1/offer/${offer.offerId}/publish`, {
    method: 'POST',
    headers
  });

  return { status: 'published', message: 'eBay offer published.', externalId: publish.listingId || offer.offerId };
}

async function publishToEtsy(listing) {
  const token = getToken('etsy');
  if (!token?.access_token) return { status: 'needs_connect', message: 'Connect Etsy first.' };
  assertFields(listing, ['title', 'description', 'price', 'quantity', 'etsyShopId', 'etsyTaxonomyId', 'etsyShippingProfileId', 'etsyReadinessStateId'], 'Etsy');

  const body = new URLSearchParams();
  body.set('quantity', String(listing.quantity || 1));
  body.set('title', listing.title);
  body.set('description', listing.description);
  body.set('price', String(listing.price));
  body.set('who_made', listing.etsyWhoMade || 'someone_else');
  body.set('when_made', listing.etsyWhenMade || '2000_2009');
  body.set('taxonomy_id', listing.etsyTaxonomyId);
  body.set('shipping_profile_id', listing.etsyShippingProfileId);
  body.set('readiness_state_id', listing.etsyReadinessStateId);

  const result = await requestJson(`https://api.etsy.com/v3/application/shops/${encodeURIComponent(listing.etsyShopId)}/listings`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token.access_token}`,
      'x-api-key': process.env.ETSY_CLIENT_ID,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body
  });

  return { status: 'published', message: 'Etsy draft listing created. Upload images and activate if required.', externalId: result.listing_id };
}

async function publishToShopify(listing) {
  const shop = normalizeShop(listing.shopifyShop);
  if (!shop) throw new Error('Shopify requires shopifyShop, for example your-shop.myshopify.com.');
  const token = getToken(`shopify:${shop}`);
  if (!token?.access_token) return { status: 'needs_connect', message: `Connect Shopify store ${shop} first.` };
  assertFields(listing, ['title', 'description', 'price'], 'Shopify');

  const media = (Array.isArray(listing.imageUrls) ? listing.imageUrls : []).map((url) => ({
    originalSource: url,
    alt: listing.title,
    mediaContentType: 'IMAGE'
  }));

  const mutation = `
    mutation CreateProduct($product: ProductCreateInput!, $media: [CreateMediaInput!]) {
      productCreate(product: $product, media: $media) {
        product { id title handle }
        userErrors { field message }
      }
    }
  `;

  const result = await requestJson(`https://${shop}/admin/api/${process.env.SHOPIFY_API_VERSION || '2026-01'}/graphql.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': token.access_token
    },
    body: JSON.stringify({
      query: mutation,
      variables: {
        product: {
          title: listing.title,
          descriptionHtml: nl2br(escapeHtml(listing.description || '')),
          vendor: listing.brand || 'CrossPost Hub',
          productType: listing.category || 'Resale',
          tags: Array.isArray(listing.tags) ? listing.tags : [],
          status: 'ACTIVE'
        },
        media
      }
    })
  });

  const payload = result.data?.productCreate;
  if (payload?.userErrors?.length) throw new Error(payload.userErrors.map((e) => e.message).join('; '));
  return { status: 'published', message: 'Shopify product created.', externalId: payload?.product?.id };
}

async function publishToDepop(listing) {
  if (!process.env.DEPOP_API_KEY) return { status: 'needs_connect', message: 'Set DEPOP_API_KEY after Depop partner approval.' };
  assertFields(listing, ['sku', 'description', 'price', 'quantity', 'depopTaxonomy'], 'Depop');
  const [department, productType] = String(listing.depopTaxonomy).split(':');
  if (!department || !productType) throw new Error('Depop taxonomy must be department:product_type, for example menswear:tshirts.');

  const result = await requestJson(`${process.env.DEPOP_API_BASE || 'https://partnerapi.depop.com'}/api/v1/products/by-sku/${encodeURIComponent(listing.sku)}/`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.DEPOP_API_KEY}`
    },
    body: JSON.stringify({
      description: listing.description,
      price: { amount: String(listing.price), currency: listing.currency || 'USD' },
      quantity: Number(listing.quantity || 1),
      department,
      product_type: productType,
      brand: listing.brand || undefined,
      colour: listing.color ? [listing.color] : undefined,
      size: listing.size || undefined,
      tags: Array.isArray(listing.tags) ? listing.tags.slice(0, 5) : undefined,
      images: Array.isArray(listing.imageUrls) ? listing.imageUrls : []
    })
  });

  return { status: 'published', message: 'Depop listing created or updated.', externalId: result.product_id || result.sku };
}

function ebayAuthBase() {
  return process.env.EBAY_ENV === 'sandbox'
    ? 'https://auth.sandbox.ebay.com/oauth2/authorize'
    : 'https://auth.ebay.com/oauth2/authorize';
}

function ebayTokenUrl() {
  return process.env.EBAY_ENV === 'sandbox'
    ? 'https://api.sandbox.ebay.com/identity/v1/oauth2/token'
    : 'https://api.ebay.com/identity/v1/oauth2/token';
}

function ebayApiBase() {
  return process.env.EBAY_ENV === 'sandbox'
    ? 'https://api.sandbox.ebay.com'
    : 'https://api.ebay.com';
}

function mapEbayCondition(condition = '') {
  const lower = condition.toLowerCase();
  if (lower.includes('new')) return 'NEW';
  if (lower.includes('parts')) return 'FOR_PARTS_OR_NOT_WORKING';
  return 'USED_EXCELLENT';
}

function assertFields(object, fields, label) {
  const missing = fields.filter((field) => object[field] === undefined || object[field] === null || String(object[field]).trim() === '');
  if (missing.length) throw new Error(`${label} missing required fields: ${missing.join(', ')}`);
}

async function postForm(url, data, headers = {}) {
  return requestJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
    body: new URLSearchParams(data)
  });
}

async function postJson(url, data, headers = {}) {
  return requestJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data)
  });
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
  if (!response.ok) {
    const message = json?.errors?.[0]?.message || json?.error_description || json?.error?.message || json?.message || text || `HTTP ${response.status}`;
    throw new Error(message);
  }
  return json;
}

function loadStore() {
  try {
    if (!fs.existsSync(STORE_FILE)) return {};
    return JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function writeStore(store) {
  fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2));
}

function saveToken(key, token) {
  const store = loadStore();
  store[key] = { encrypted: encrypt(JSON.stringify(token)), meta: store[key]?.meta || {} };
  writeStore(store);
}

function addTokenMeta(key, meta) {
  const store = loadStore();
  if (!store[key]) store[key] = { encrypted: null, meta: {} };
  store[key].meta = { ...(store[key].meta || {}), ...meta };
  writeStore(store);
}

function getToken(key) {
  const record = loadStore()[key];
  if (!record?.encrypted) return null;
  try { return JSON.parse(decrypt(record.encrypted)); }
  catch { return null; }
}

function encryptionKey() {
  return crypto.createHash('sha256').update(process.env.TOKEN_ENCRYPTION_KEY || 'dev-only-change-me').digest();
}

function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

function decrypt(payload) {
  const data = Buffer.from(payload, 'base64url');
  const iv = data.subarray(0, 12);
  const tag = data.subarray(12, 28);
  const encrypted = data.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

function randomString(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function sha256Base64Url(value) {
  return crypto.createHash('sha256').update(value).digest('base64url');
}

function normalizeShop(value) {
  const shop = String(value || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) return '';
  return shop;
}

function validShopifyHmac(query, secret) {
  if (!secret) return false;
  const { hmac, signature, ...rest } = query;
  const message = Object.keys(rest)
    .sort()
    .map((key) => `${key}=${Array.isArray(rest[key]) ? rest[key].join(',') : rest[key]}`)
    .join('&');
  const digest = crypto.createHmac('sha256', secret).update(message).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(digest, 'hex'), Buffer.from(String(hmac), 'hex'));
}

function requireEnv(names) {
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(', ')}`);
}

function nl2br(text) {
  return text.replace(/\n/g, '<br>');
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function successPage(message) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Connected</title><style>body{font-family:system-ui;margin:0;display:grid;place-items:center;min-height:100vh;background:#f8fafc;color:#0f172a}.card{background:white;border:1px solid #dbe3ef;border-radius:24px;padding:32px;box-shadow:0 24px 60px rgba(15,23,42,.09);max-width:680px}</style></head><body><main class="card"><h1>Connected</h1><p>${message}</p></main></body></html>`;
}

app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ error: error.message || 'Server error' });
});

app.listen(PORT, () => {
  console.log(`CrossPost Hub backend listening on port ${PORT}`);
});
