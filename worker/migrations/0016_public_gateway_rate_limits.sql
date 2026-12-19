-- Atomic, per-client fixed-window limits for the public order gateway.
-- Only a SHA-256 client key is stored; raw client IP addresses are never persisted.
CREATE TABLE public_rate_limits (
  rate_key TEXT PRIMARY KEY NOT NULL CHECK (length(rate_key) = 64),
  window_start INTEGER NOT NULL CHECK (window_start > 0),
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  expires_at INTEGER NOT NULL CHECK (expires_at > window_start)
);

CREATE INDEX public_rate_limits_expiry_idx ON public_rate_limits(expires_at);
