# ElsGlobal USD-IDR rate Worker

Read-only rate service for https://elsglobal.my.id/. The service keeps separate central caches and endpoints so changing the PPOB conversion rate does not alter the existing general USD-IDR/JISDOR display.

## Public endpoints

- `GET /v1/public/usd-idr`: existing Bank Indonesia JISDOR reference rate. Keep this endpoint for the existing general display.
- `GET /v1/public/ppob-usd-idr`: Bank Indonesia Kurs Transaksi USD **Beli** side, preserving two decimal places. PPOB MEC conversion pages use this endpoint only.

Both endpoints allow only the exact ElsGlobal origin and support GET/OPTIONS only. They cannot initiate or modify transactions.

## Provisioning and migration

1. Use the existing D1 database `elsglobal-usd-idr-rate-db`.
2. Apply pending migrations from this directory, including `0003_ppob_bi_transaction_buy_rate_cache.sql`, before deploying the Worker.
3. Deploy with `npx wrangler deploy`.
4. Verify both endpoints with an Origin header of `https://elsglobal.my.id`.

The Worker refreshes the JISDOR and PPOB Kurs Transaksi caches separately on its scheduled run. Each endpoint also refreshes on demand when its own cache expires. If Bank Indonesia is temporarily unavailable, each endpoint serves only its own last valid cached value and marks it stale; neither cache overwrites the other.

## PPOB calculation scope

The PPOB pages `pulsa.html`, `paket-data.html`, `token-listrik.html`, and `dompet-digital.html` use the Kurs Transaksi BI **Beli** rate when calculating the MEC amount for Rupiah-denominated products. Other pages continue using the existing JISDOR endpoint.
