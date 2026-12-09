export function kolkataDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value])) as { year: string; month: string; day: string };
}

export function indianFinancialYear(date: Date) {
  const { year, month } = kolkataDateParts(date);
  const startYear = Number(year) - (Number(month) < 4 ? 1 : 0);
  return `${startYear}-${String(startYear + 1).slice(-2)}`;
}

export function billSequenceKey(prefix: string, date: Date) { return `${prefix}/${indianFinancialYear(date)}`; }
export function formatBillNumber(prefix: string, financialYear: string, sequence: number) { return `${prefix}/${financialYear}/${String(sequence).padStart(5, "0")}`; }

