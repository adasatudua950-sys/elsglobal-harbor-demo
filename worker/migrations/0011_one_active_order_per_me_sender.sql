-- Enforce one concurrently payable order per ME sender address.
-- This prevents the scanner from having to guess which active checkout a
-- transfer from the same wallet belongs to. A sender can create another order
-- after the previous order leaves the payable/underpayment states.
CREATE UNIQUE INDEX IF NOT EXISTS idx_mec_usdt_one_active_order_per_sender
ON mec_usdt_orders(lower(expected_me_sender_address))
WHERE expected_me_sender_address IS NOT NULL
  AND status IN ('MENUNGGU_PEMBAYARAN', 'MENUNGGU_VERIFIKASI', 'JUMLAH_KURANG');
