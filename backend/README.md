# ElsGlobal MEC–USDT Backend Foundation

This directory is an isolated backend foundation. It does not change the existing GitHub Pages website, DNS, Google Sheets workflow, or production `app.js`.

## Safety state

- No MEC deposit verification is enabled yet.
- No USDT transfer or wallet signing is implemented.
- No private key, seed phrase, API key, or wallet credential belongs in this repository.
- The Cloudflare Worker currently exposes only a health check and CORS preflight.
- Do not connect this Worker to the live order form until the Mainnet API, MEC denomination/decimal precision, and database binding are confirmed.

## Agreed transaction model

1. Seller creates an order and supplies a BEP-20 USDT recipient address.
2. Backend locks the MEC/USD price using server UTC and locks the recipient address.
3. Seller sends MEC directly to the ElsGlobal ME Network Mainnet receiving address shown on the order.
4. Backend verifies the Mainnet deposit and rejects duplicate transaction hashes.
5. Payout is calculated proportionally from verified MEC received:
   `USDT = (verified_MEC / 1.04) × locked_price_USD`.
6. USDT payout is a separate, guarded operation. It remains disabled until explicit security and live-network testing are complete.

The 4% factor is a price buffer, **not** a network or gas fee. ElsGlobal covers USDT network gas.

## Fixed project settings

- MEC Mainnet receiving address: `me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc`
- ME Network Testnet address (testing only): `me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0`
- USDT BEP-20 sender address: `0x29A6463B7B5c2865568714Efa0aB394CcE49c3F4`
- Allowed website origin: `https://elsglobal.my.id`
- Minimum redemption: 0.1 MEC
- Price reference discussed: USD 10.06 on 2026-12-09
- Price step: USD 0.01 per day at 00:00 UTC
- Order expiry: next 00:00 UTC

Price base date and exact MEC decimal precision must be verified before implementing authoritative order calculations. Do not infer chain denomination from the visible address.

## Files

- `src/index.js`: minimal Cloudflare Worker shell; health endpoint only.
- `schema.sql`: D1 schema for orders, deposits, and payout audit records.
- `wrangler.toml`: deployment template; replace the D1 database ID only after creating the database.

## Local checks / deployment preparation

1. Create a Cloudflare D1 database for this project.
2. Apply `schema.sql` to that database.
3. Replace the placeholder `database_id` in `wrangler.toml`.
4. Confirm the Worker name and allowed origin match the existing isolated Worker.
5. Deploy only to the new Worker. Do not edit DNS or GitHub Pages settings.

The schema is prepared for future use; the current Worker does not read or write it yet.
