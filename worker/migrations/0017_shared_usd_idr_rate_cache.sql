-- One authoritative USD/IDR quote shared by every ElsGlobal client device.
CREATE TABLE public_exchange_rate_cache (
 singleton_id INTEGER PRIMARY KEY NOT NULL CHECK(singleton_id=1),
 rate_idr INTEGER NOT NULL CHECK(rate_idr BETWEEN 10000 AND 25000),
 source TEXT NOT NULL CHECK(length(source) BETWEEN 1 AND 80),
 fetched_at_ms INTEGER NOT NULL CHECK(fetched_at_ms>0)
);
