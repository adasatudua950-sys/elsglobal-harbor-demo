-- BSC Buy MEC automatic incoming-transfer scanner state and manual-review queue.
-- The cursor is intentionally empty: an operator must choose and review the start block.

CREATE TABLE mec_bsc_buy_scan_cursor (
  singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
  chain_id TEXT NOT NULL CHECK (chain_id = 'bsc-mainnet'),
  last_processed_block TEXT NOT NULL CHECK (
    last_processed_block <> '' AND last_processed_block NOT GLOB '*[^0-9]*'
  ),
  updated_at TEXT NOT NULL
);

CREATE TABLE mec_bsc_buy_review_queue (
  tx_hash TEXT PRIMARY KEY CHECK (
    length(tx_hash) = 66 AND lower(substr(tx_hash,1,2)) = '0x'
    AND lower(substr(tx_hash,3)) NOT GLOB '*[^0-9a-f]*'
  ),
  token_contract TEXT NOT NULL,
  token_symbol TEXT NOT NULL CHECK (token_symbol IN ('USDT','USDC')),
  sender TEXT NOT NULL,
  recipient TEXT NOT NULL,
  amount_base_units TEXT NOT NULL,
  block_number TEXT NOT NULL,
  review_reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RESOLVED','REJECTED')),
  first_seen_at TEXT NOT NULL,
  reviewed_at TEXT
);

CREATE INDEX idx_mec_bsc_buy_review_pending
  ON mec_bsc_buy_review_queue(status, first_seen_at);
