export function maskPhoneNumber(number?: string | null): string {
  const digits = number?.replace(/\D/g, "") ?? "";
  return digits ? `•••• ${digits.slice(-4)}` : "";
}
