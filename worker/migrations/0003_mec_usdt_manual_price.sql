-- Isolated MEC/USDT manual reference-price schedule. Does not touch PPOB or storefront data.
CREATE TABLE IF NOT EXISTS mec_usdt_price_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  next_change_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mec_usdt_price_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_key TEXT NOT NULL UNIQUE,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  change_type TEXT NOT NULL CHECK (change_type IN ('INITIAL','DAILY_INCREMENT','MANUAL')),
  effective_at TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  note TEXT
);

INSERT OR IGNORE INTO mec_usdt_price_settings
  (id, price_cents, next_change_at, version, updated_at)
VALUES
  (1, 1007, '2026-12-10T00:00:00.000Z', 1, '2026-12-09T21:47:06.000Z');

INSERT INTO mec_usdt_price_history
  (event_key, price_cents, change_type, effective_at, recorded_at, note)
SELECT 'initial:1', 1007, 'INITIAL', '2026-12-09T21:47:06.000Z', '2026-12-09T21:47:06.000Z',
       'Harga awal dikonfirmasi admin ElsGlobal: US$10.07; kenaikan harian US$0.01 pada 00:00 UTC.'
WHERE NOT EXISTS (
  SELECT 1 FROM mec_usdt_price_history WHERE event_key = 'initial:1'
);
