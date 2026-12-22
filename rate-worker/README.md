# ElsGlobal shared USD-IDR rate Worker

Standalone, read-only rate service for the display on https://elsglobal.my.id/.
It is intentionally isolated from the MEC/USDT transaction Workers and PPOB.

## Rate source

- Binance P2P public C2C ad-list endpoint.
- Pair: USDT/IDR.
- Side: SELL (the advertiser sells USDT; the reference represents selling USDT to receive IDR).
- The Worker calculates the median of at least three valid prices in the returned ad sample.
- Refresh interval: five minutes, shared centrally through the existing D1 cache.
- If Binance is unavailable, only a previous Binance P2P value may be returned as stale. Legacy Frankfurter/FX cache values are never relabeled as Binance.

The endpoint is read-only and cannot initiate or modify transactions.

## Provisioning

1. Use the existing Cloudflare Worker `elsglobal-usd-idr-rate` and D1 database `elsglobal-usd-idr-rate-db`.
2. Deploy only this Worker from this directory after reviewing the PR.
3. Verify `GET https://elsglobal-usd-idr-rate.<account-subdomain>.workers.dev/v1/public/usd-idr` with an Origin header of `https://elsglobal.my.id`.
