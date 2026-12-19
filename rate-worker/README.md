# ElsGlobal shared USD-IDR rate Worker

Standalone, read-only rate service for the display on https://elsglobal.my.id/.
It is intentionally isolated from the MEC/USDT transaction Workers and PPOB.

## Provisioning
1. Create a new Cloudflare D1 database named `elsglobal-usd-idr-rate-db`.
2. Replace the placeholder `database_id` in `wrangler.toml`.
3. From this directory run `npx wrangler d1 migrations apply elsglobal-usd-idr-rate-db --remote`.
4. Deploy with `npx wrangler deploy`.
5. Verify `GET https://elsglobal-usd-idr-rate.<account-subdomain>.workers.dev/v1/public/usd-idr` using an Origin header of `https://elsglobal.my.id`.

Only the exact ElsGlobal origin is allowed. The endpoint supports GET/OPTIONS only and cannot initiate or modify transactions. The shared rate refreshes centrally every five minutes, with the last central value returned if providers fail.
