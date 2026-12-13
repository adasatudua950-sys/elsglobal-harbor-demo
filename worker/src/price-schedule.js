// Manual ElsGlobal MEC/USDT reference-price schedule.
// Prices are integer cents and schedule boundaries are UTC. No floating-point arithmetic.
const DAY_MS = 86_400_000;
// Keep each D1 batch well below the platform statement limit (one settings UPDATE + history rows).
const MAX_DAILY_INCREMENTS_PER_BATCH = 50;
// Bound work per request. If more catch-up remains, fail closed; the next request resumes from the
// last committed UTC boundary instead of quoting a stale price or building an unbounded batch.
const MAX_CATCH_UP_BATCHES_PER_CALL = 5;

function validCents(value) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new TypeError("priceCents must be a positive safe integer");
  return value;
}
function validDate(value, field) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError(`${field} must be a valid timestamp`);
  return date;
}
function requireDb(db) {
  if (!db || typeof db.prepare !== "function" || typeof db.batch !== "function") {
    throw new TypeError("A Cloudflare D1 database binding is required");
  }
}
export function formatUsdCents(cents) {
  validCents(cents);
  return `$${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}
export function parseUsdCents(value) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]*)\.[0-9]{2}$/.test(value)) {
    throw new TypeError("priceUsd must be a decimal string with exactly two digits");
  }
  const [whole, fraction] = value.split(".");
  return validCents(Number(whole) * 100 + Number(fraction));
}
export function calculateDailyPriceRollForward(settings, now = new Date()) {
  const priceCents = validCents(Number(settings?.price_cents));
  const nextChange = validDate(settings?.next_change_at, "next_change_at");
  const current = validDate(now, "now");
  if (current.getTime() < nextChange.getTime()) {
    return { changed: false, priceCents, nextChangeAt: nextChange.toISOString(), increments: [] };
  }
  const dueSteps = Math.floor((current.getTime() - nextChange.getTime()) / DAY_MS) + 1;
  const steps = Math.min(dueSteps, MAX_DAILY_INCREMENTS_PER_BATCH);
  const newPrice = validCents(priceCents + steps);
  const increments = Array.from({ length: steps }, (_, index) => ({
    priceCents: priceCents + index + 1,
    changeType: "DAILY_INCREMENT",
    effectiveAt: new Date(nextChange.getTime() + index * DAY_MS).toISOString()
  }));
  return {
    changed: true,
    priceCents: newPrice,
    nextChangeAt: new Date(nextChange.getTime() + steps * DAY_MS).toISOString(),
    increments
  };
}
export function calculateManualPriceChange(priceCentsInput, now = new Date()) {
  const priceCents = validCents(Number(priceCentsInput));
  const current = validDate(now, "now");
  const nextMidnight = new Date(current);
  nextMidnight.setUTCHours(24, 0, 0, 0);
  return {
    priceCents,
    nextChangeAt: nextMidnight.toISOString(),
    history: { priceCents, changeType: "MANUAL", effectiveAt: current.toISOString() }
  };
}

/** Read and atomically roll forward due daily increases in bounded, resumable D1 batches. */
export async function getCurrentPrice(db, now = new Date()) {
  requireDb(db);
  const current = validDate(now, "now");
  let lastCommitted = null;

  for (let batchIndex = 0; batchIndex < MAX_CATCH_UP_BATCHES_PER_CALL; batchIndex++) {
    let committed = false;

    for (let attempt = 0; attempt < 5; attempt++) {
      const settings = await db.prepare("SELECT id, price_cents, next_change_at, version FROM mec_usdt_price_settings WHERE id = 1").first();
      if (!settings) throw new Error("MEC_USDT_PRICE_NOT_INITIALIZED");
      const plan = calculateDailyPriceRollForward(settings, current);
      if (!plan.changed) {
        return {
          priceCents: plan.priceCents,
          priceUsd: formatUsdCents(plan.priceCents),
          nextChangeAt: plan.nextChangeAt,
          version: Number(settings.version)
        };
      }

      const oldVersion = Number(settings.version);
      const newVersion = oldVersion + plan.increments.length;
      const recordedAt = current.toISOString();
      const statements = [
        db.prepare(`UPDATE mec_usdt_price_settings
          SET price_cents = ?, next_change_at = ?, version = ?, updated_at = ?
          WHERE id = 1 AND version = ?`).bind(
            plan.priceCents, plan.nextChangeAt, newVersion, recordedAt, oldVersion
          ),
        ...plan.increments.map((item, index) => db.prepare(`INSERT INTO mec_usdt_price_history
          (event_key, price_cents, change_type, effective_at, recorded_at, note)
          SELECT ?, ?, ?, ?, ?, ?
          WHERE EXISTS (
            SELECT 1 FROM mec_usdt_price_settings
            WHERE id = 1 AND version = ? AND price_cents = ? AND next_change_at = ?
          )`).bind(
            `daily:${oldVersion}:${newVersion}:${index + 1}`,
            item.priceCents, item.changeType, item.effectiveAt, recordedAt,
            "Kenaikan otomatis US$0.01 pada 00:00 UTC",
            newVersion, plan.priceCents, plan.nextChangeAt
          ))
      ];

      try {
        const results = await db.batch(statements);
        if (Number(results[0]?.meta?.changes ?? 0) === 1) {
          lastCommitted = {
            priceCents: plan.priceCents,
            priceUsd: formatUsdCents(plan.priceCents),
            nextChangeAt: plan.nextChangeAt,
            version: newVersion
          };
          committed = true;
          break;
        }
      } catch (error) {
        // Another request may have won the same compare-and-swap; re-read and retry.
        if (attempt === 4) throw error;
      }
    }

    if (!committed) throw new Error("MEC_USDT_PRICE_UPDATE_CONTENTION");
    // If the last committed chunk reached the current time, it is safe to return this quote.
    if (new Date(lastCommitted.nextChangeAt).getTime() > current.getTime()) return lastCommitted;
  }

  // Progress is committed in bounded chunks, but do not return an out-of-date quote.
  throw new Error("MEC_USDT_PRICE_CATCH_UP_INCOMPLETE");
}

/** Admin correction is immediate and resets the next automatic increase to next UTC midnight. */
export async function setManualPrice(db, priceCentsInput, now = new Date()) {
  requireDb(db);
  const plan = calculateManualPriceChange(priceCentsInput, now);
  const recordedAt = validDate(now, "now").toISOString();
  for (let attempt = 0; attempt < 5; attempt++) {
    const settings = await db.prepare("SELECT version FROM mec_usdt_price_settings WHERE id = 1").first();
    if (!settings) throw new Error("MEC_USDT_PRICE_NOT_INITIALIZED");
    const oldVersion = Number(settings.version);
    const newVersion = oldVersion + 1;
    try {
      const results = await db.batch([
        db.prepare(`UPDATE mec_usdt_price_settings
          SET price_cents = ?, next_change_at = ?, version = ?, updated_at = ?
          WHERE id = 1 AND version = ?`).bind(
            plan.priceCents, plan.nextChangeAt, newVersion, recordedAt, oldVersion
          ),
        db.prepare(`INSERT INTO mec_usdt_price_history
          (event_key, price_cents, change_type, effective_at, recorded_at, note)
          SELECT ?, ?, 'MANUAL', ?, ?, 'Koreksi harga manual oleh admin'
          WHERE EXISTS (
            SELECT 1 FROM mec_usdt_price_settings
            WHERE id = 1 AND version = ? AND price_cents = ? AND next_change_at = ?
          )`).bind(
            `manual:${newVersion}`, plan.priceCents, recordedAt, recordedAt,
            newVersion, plan.priceCents, plan.nextChangeAt
          )
      ]);
      if (Number(results[0]?.meta?.changes ?? 0) === 1) {
        return {
          priceCents: plan.priceCents,
          priceUsd: formatUsdCents(plan.priceCents),
          nextChangeAt: plan.nextChangeAt,
          version: newVersion
        };
      }
    } catch (error) {
      if (attempt === 4) throw error;
    }
  }
  throw new Error("MEC_USDT_PRICE_UPDATE_CONTENTION");
}
