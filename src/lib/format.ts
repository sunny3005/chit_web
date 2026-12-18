export function formatCurrency(amount: number | string): string {
  const raw = typeof amount === "string" ? Number(amount) : amount;
  const value = Number.isFinite(raw) ? raw : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatDate(date: Date | string): string {
  const value = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(value);
}

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** PDF's built-in Helvetica has no ₹ glyph, so PDFs print "Rs." instead. */
export function formatCurrencyPdf(amount: number | string): string {
  return formatCurrency(amount).replace("₹", "Rs. ");
}
