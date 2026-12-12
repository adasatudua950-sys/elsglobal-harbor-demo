
const ALLOWED_ORIGIN = "https://elsglobal.my.id";

const MEC_NETWORKS = {
  mainnet: {
    rest: "https://api.mec.me",
    receiver: "me1nrnq23purh95la5yfs9ghm5d9yxc0u5qzul4hc",
  },
  testnet: {
    rest: "https://beta-hub-1317.explorer-testnet.me",
    receiver: "me1tj4ycvkunqw4wvg2898nx8n6c6eem6fc036vn0",
  },
};

const USDT_NETWORK = "BEP20";
const UMEC_PER_MEC = 100000000n;

function json(data, status = 200, origin = ALLOWED_ORIGIN) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
    },
  });
}

function error(message, status = 400) {
  return { ok: false, error: message };
}

function normalizeHash(value) {
  return String(value || "").trim().toUpperCase();
}

function formatMecAmount(rawAmount) {
  const amount = BigInt(rawAmount);
  const whole = amount / UMEC_PER_MEC;
  const fraction = (amount % UMEC_PER_MEC)
    .toString()
    .padStart(8, "0")
    .replace(/0+$/, "");

  return fraction ? `${whole}.${fraction}` : whole.toString();
}

async function verifyMecTransaction(network, hash) {
  const config = MEC_NETWORKS[network];

  if (!config) {
    throw new Error("INVALID_MEC_NETWORK");
  }

  const url =
    `${config.rest}/cosmos/tx/v1beta1/txs/${encodeURIComponent(hash)}`;


let response;

try {
  response = await fetch(url, {
    method: "GET",
    headers: { "Accept": "application/json" },
  });
} catch (e) {
  throw new Error(
    `MEC_EXPLORER_FETCH_FAILED: ${e.message}`
  );
}

if (!response.ok) {
  const responseText = await response.text();

  throw new Error(
    `MEC_EXPLORER_HTTP_${response.status}: ${responseText.slice(0, 200)}`
  );
}


  const data = await response.json();
  const txResponse = data.tx_response;

  if (!txResponse) {
    throw new Error("INVALID_EXPLORER_RESPONSE");
  }

  if (normalizeHash(txResponse.txhash) !== hash) {
    throw new Error("TRANSACTION_HASH_MISMATCH");
  }

  if (Number(txResponse.code) !== 0) {
    throw new Error("MEC_TRANSACTION_FAILED");
  }

  const messages = data.tx?.body?.messages || [];
  const matching = messages.filter((message) => {
    const type = message["@type"] || "";
    return (
      type.endsWith("MsgSend") &&
      message.to_address === config.receiver
    );
  });

  if (matching.length !== 1) {
    throw new Error("MEC_TRANSFER_NOT_FOUND_OR_AMBIGUOUS");
  }

  const transfer = matching[0];
  const coins = transfer.amount || [];

  if (coins.length !== 1 || coins[0].denom !== "umec") {
    throw new Error("UNSUPPORTED_MEC_DENOMINATION");
  }

  const rawAmount = String(coins[0].amount || "");

  if (!/^[0-9]+$/.test(rawAmount) || BigInt(rawAmount) <= 0n) {
    throw new Error("INVALID_MEC_AMOUNT");
  }

  return {
    sender: transfer.from_address || null,
    receiver: transfer.to_address,
    rawAmount,
    denom: coins[0].denom,
    amount: formatMecAmount(rawAmount),
    height: String(txResponse.height || ""),
    timestamp: txResponse.timestamp || null,
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Vary": "Origin",
        },
      });
    }

    if (origin && origin !== ALLOWED_ORIGIN) {
      return json(error("ORIGIN_NOT_ALLOWED"), 403, ALLOWED_ORIGIN);
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (request.method === "GET" && path === "/health") {
        return json({
          ok: true,
          service: "elsglobal-mec-auto",
          status: "running",
        });
      }

      if (request.method === "GET" && path === "/db-check") {
        const result = await env.DB.prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='swap_orders'"
        ).first();

        return json({
          ok: true,
          database: "connected",
          table: "swap_orders",
          table_exists: !!result,
        });
      }

      if (request.method !== "POST") {
        return json(error("METHOD_NOT_ALLOWED"), 405);
      }

      if (origin !== ALLOWED_ORIGIN) {
        return json(error("ORIGIN_REQUIRED_OR_NOT_ALLOWED"), 403);
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return json(error("INVALID_JSON"), 400);
      }

      // CREATE ORDER
      if (path === "/api/swap/create") {
        const network = String(body.mecNetwork || "").toLowerCase();
        const hash = normalizeHash(body.mecTxHash);
        const usdtReceiver = String(body.usdtReceiver || "").trim();

        if (!MEC_NETWORKS[network]) {
          return json(error("INVALID_MEC_NETWORK"), 400);
        }

        if (!/^[A-F0-9]{64}$/.test(hash)) {
          return json(error("INVALID_MEC_TX_HASH"), 400);
        }

        if (!/^0x[a-fA-F0-9]{40}$/.test(usdtReceiver)) {
          return json(error("INVALID_USDT_RECEIVER"), 400);
        }

        const orderId = `MEC-${crypto.randomUUID().toUpperCase()}`;

        try {
          await env.DB.prepare(`
            INSERT INTO swap_orders (
              order_id,
              direction,
              mec_network,
              mec_tx_hash,
              mec_receiver,
              usdt_network,
              usdt_receiver,
              status,
              verification_status,
              payout_status
            ) VALUES (?, 'MEC_TO_USDT', ?, ?, ?, ?, ?, 'PENDING_VERIFICATION', 'PENDING', 'NOT_SENT')
          `).bind(
            orderId,
            network,
            hash,
            MEC_NETWORKS[network].receiver,
            USDT_NETWORK,
            usdtReceiver
          ).run();
        } catch (e) {
          const message = String(e?.message || e);
          if (message.includes("UNIQUE")) {
            return json(error("MEC_TX_HASH_ALREADY_USED"), 409);
          }
          throw e;
        }

        return json({
          ok: true,
          orderId,
          status: "PENDING_VERIFICATION",
          verificationStatus: "PENDING",
          payoutStatus: "NOT_SENT",
          mecNetwork: network,
          mecTxHash: hash,
          usdtNetwork: USDT_NETWORK,
          message: "Pesanan tercatat. Menunggu verifikasi transaksi MEC.",
        }, 201);
      }

      // VERIFY MEC TRANSACTION — DOES NOT SEND USDT
      if (path === "/api/swap/verify") {
        const orderId = String(body.orderId || "").trim();

        if (!orderId) {
          return json(error("ORDER_ID_REQUIRED"), 400);
        }

        const order = await env.DB.prepare(`
          SELECT
            order_id,
            mec_network,
            mec_tx_hash,
            mec_receiver,
            usdt_receiver,
            status,
            verification_status,
            payout_status,
            mec_amount,
            mec_sender
          FROM swap_orders
          WHERE order_id = ?
          LIMIT 1
        `).bind(orderId).first();

        if (!order) {
          return json(error("ORDER_NOT_FOUND"), 404);
        }

        if (order.verification_status === "VERIFIED") {
          return json({
            ok: true,
            orderId: order.order_id,
            status: order.status,
            verificationStatus: "VERIFIED",
            payoutStatus: order.payout_status,
            mecAmount: order.mec_amount,
            mecSender: order.mec_sender,
            message: "Transaksi MEC sudah pernah diverifikasi.",
          });
        }

        if (order.status !== "PENDING_VERIFICATION") {
          return json(error("ORDER_NOT_PENDING_VERIFICATION"), 409);
        }

        let verified;
        try {
          verified = await verifyMecTransaction(
            order.mec_network,
            normalizeHash(order.mec_tx_hash)
          );
        } catch (e) {
          const reason = String(e?.message || "MEC_VERIFICATION_FAILED");
          return json({
            ok: false,
            orderId: order.order_id,
            verificationStatus: "PENDING",
            payoutStatus: "NOT_SENT",
            error: reason,
          }, 422);
        }

        if (verified.receiver !== order.mec_receiver) {
          return json(error("MEC_RECEIVER_MISMATCH"), 422);
        }

        await env.DB.prepare(`
          UPDATE swap_orders
          SET
            mec_sender = ?,
            mec_amount = ?,
            mec_denom = ?,
            status = 'MEC_VERIFIED_AWAITING_PAYOUT',
            verification_status = 'VERIFIED',
            payout_status = 'NOT_SENT',
            verified_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
          WHERE order_id = ?
            AND verification_status = 'PENDING'
            AND status = 'PENDING_VERIFICATION'
        `).bind(
          verified.sender,
          verified.amount,
          verified.denom,
          order.order_id
        ).run();

        const updated = await env.DB.prepare(`
          SELECT status, verification_status, payout_status
          FROM swap_orders
          WHERE order_id = ?
          LIMIT 1
        `).bind(order.order_id).first();

        return json({
          ok: true,
          orderId: order.order_id,
          mecNetwork: order.mec_network,
          mecTxHash: order.mec_tx_hash,
          mecSender: verified.sender,
          mecReceiver: verified.receiver,
          mecAmount: verified.amount,
          mecDenom: verified.denom,
          blockHeight: verified.height,
          transactionTime: verified.timestamp,
          status: updated.status,
          verificationStatus: updated.verification_status,
          payoutStatus: updated.payout_status,
          message: "MEC berhasil diverifikasi. USDT belum dikirim.",
        });
      }

      return json(error("NOT_FOUND"), 404);
    } catch (e) {
      return json({
        ok: false,
        error: "INTERNAL_SERVER_ERROR",
        detail: String(e?.message || e),
      }, 500);
    }
  },
};
