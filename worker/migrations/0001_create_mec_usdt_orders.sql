-- Dedicated MEC -> USDT order ledger. No PPOB tables or data are touched.
CREATE TABLE IF NOT EXISTS mec_usdt_orders (
  order_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  requested_mec_base_units TEXT NOT NULL CHECK (requested_mec_base_units <> '' AND requested_mec_base_units NOT GLOB '*[^0-9]*'),
  fee_mec_base_units TEXT NOT NULL CHECK (fee_mec_base_units <> '' AND fee_mec_base_units NOT GLOB '*[^0-9]*'),
  expected_total_mec_base_units TEXT NOT NULL CHECK (expected_total_mec_base_units <> '' AND expected_total_mec_base_units NOT GLOB '*[^0-9]*'),
  locked_usdt_base_units TEXT NOT NULL CHECK (locked_usdt_base_units <> '' AND locked_usdt_base_units NOT GLOB '*[^0-9]*'),
  locked_rate TEXT NOT NULL,
  quote_created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'MENUNGGU_PEMBAYARAN'
    CHECK (status IN ('MENUNGGU_PEMBAYARAN','MENUNGGU_VERIFIKASI','JUMLAH_KURANG','PERLU_PENINJAUAN','TERVERIFIKASI','PAYOUT_DIPROSES','SELESAI','PAYOUT_GAGAL')),
  incoming_mec_tx_hash TEXT UNIQUE,
  incoming_sender TEXT,
  actual_mec_base_units TEXT,
  incoming_verified_at TEXT,
  payout_usdt_tx_hash TEXT UNIQUE,
  payout_usdt_base_units TEXT,
  payout_submitted_at TEXT,
  payout_confirmed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mec_usdt_orders_status_created
  ON mec_usdt_orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_mec_usdt_orders_created
  ON mec_usdt_orders(created_at DESC);
