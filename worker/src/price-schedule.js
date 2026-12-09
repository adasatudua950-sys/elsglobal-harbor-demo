// Manual ElsGlobal MEC/USDT reference-price schedule.
// All prices are integer cents; all schedule boundaries are UTC. Never use floats.
const DAY_MS = 86_400_000;
const UINT = /^(0|[1-9][0-9]*)$/;

function validCents(value) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError("priceCents must be a positive safe integer");
  }
  return value;
}

function validDate(value, field) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError(`${field} must be a valid timestamp`);
  return date;
}

export function formatUsdCents(cents) {
  validCents(cents);
  return `$${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

/**
 * Advance the daily +$0.01 schedule, including missed days.
 * Caller must persist the returned state and history atomically with a version/CAS check.
 */
export function calculateDailyPriceRollForward(settings, now = new Date()) {
  const priceCents = validCents(Number(settings?.price_cents));
  const nextChange = validDate(settings?.next_change_at, "next_change_at");
  const current = validDate(now, "now");

  if (current.getTime() < nextChange.getTime()) {
    return {
      changed: false,
      priceCents,
      nextChangeAt: nextChange.toISOString(),
      increments: []
    };
  }

  const steps = Math.floor((current.getTime() - nextChange.getTime()) / DAY_MS) + 1;
  const newPrice = validCents(priceCents + steps);
  const increments = Array.from({ length: steps }, (_, index) => {
    const effectiveAt = new Date(nextChange.getTime() + index * DAY_MS).toISOString();
    return {
      priceCents: priceCents + index + 1,
      changeType: "DAILY_INCREMENT",
      effectiveAt
    };
  });

  return {
    changed: true,
    priceCents: newPrice,
    nextChangeAt: new Date(nextChange.getTime() + steps * DAY_MS).toISOString(),
    increments
  };
}

/** A manual correction takes effect immediately; the next automatic rise is next UTC midnight. */
export function calculateManualPriceChange(priceCentsInput, now = new Date()) {
  const priceCents = validCents(Number(priceCentsInput));
  const current = validDate(now, "now");
  const nextMidnight = new Date(current);
  nextMidnight.setUTCHours(24, 0, 0, 0);
  return {
    priceCents,
    nextChangeAt: nextMidnight.toISOString(),
    history: {
      priceCents,
      changeType: "MANUAL",
      effectiveAt: current.toISOString()
    }
  };
}
