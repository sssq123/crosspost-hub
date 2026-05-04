# Marketplace API notes

## eBay

The included adapter uses the eBay Sell Inventory API pattern:

1. Create or replace an inventory item by SKU.
2. Create an offer for that SKU.
3. Publish the offer.

Before publishing, a seller needs business policies, a merchant location key, a category ID, and OAuth scopes that allow inventory operations.

## Etsy

The included adapter creates an Etsy draft listing through Open API v3.

For physical listings, Etsy requires listing details such as quantity, title, description, price, taxonomy, shipping profile, and readiness state. Many sellers also need to upload listing images and activate the draft after creation.

Only list items that are allowed by Etsy rules.

## Shopify

The included adapter uses the Admin GraphQL API `productCreate` mutation. Products may need publication/channel handling depending on your store setup.

## Depop

Depop's Selling API is private/partner-gated. The adapter is present, but it needs an approved API key. Do not try to bypass the platform with password automation.

## Poshmark and Mercari

This starter app exports CSV/manual templates. It does not automate private endpoints or ask for passwords.

## Facebook / Instagram Shops

This starter app exports catalog-friendly product data. Add an approved Meta catalog/commerce integration if you receive the required app permissions.
