import Decimal from "decimal.js";

Decimal.set({ rounding: Decimal.ROUND_HALF_UP, precision: 32 });

export function money(value: Decimal.Value) { return new Decimal(value).toFixed(2); }
export function formatMoney(value: Decimal.Value, compact = false) {
  const amount = new Decimal(value);
  if (compact) return `₹${new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(BigInt(amount.trunc().toFixed(0)))}`;
  const rupees = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(BigInt(amount.abs().trunc().toFixed(0)));
  const paise = amount.abs().mod(1).times(100).toFixed(0).padStart(2, "0");
  return `${amount.isNegative() ? "-" : ""}₹${rupees}.${paise}`;
}
