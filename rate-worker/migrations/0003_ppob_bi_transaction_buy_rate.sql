CREATE TABLE IF NOT EXISTS ppob_usd_idr_rate_cache (
  singleton_id INTEGER PRIMARY KEY NOT NULL CHECK (singleton_id = 1),
  rate_idr REAL NOT NULL CHECK (rate_idr BETWEEN 10000 AND 25000),
  source TEXT NOT NULL CHECK (length(source) BETWEEN 1 AND 100),
  fetched_at_ms INTEGER NOT NULL CHECK (fetched_at_ms > 0),
  publication_date TEXT NOT NULL
);
