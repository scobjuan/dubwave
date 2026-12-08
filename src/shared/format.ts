/**
 * Formats a byte count in megabytes (10^6 bytes, as browsers show downloads).
 * @param bytes - byte count
 * @param language - interface language
 * @param decimals - digits after the decimal separator
 * @returns the number, without unit
 */
export function formatMegabytes(
  bytes: number,
  language: string,
  decimals: number
): string {
  const options = {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }
  try {
    return new Intl.NumberFormat(language, options).format(bytes / 1e6)
  } catch {
    // An unknown language tag: fall back to the default locale.
    return new Intl.NumberFormat(undefined, options).format(bytes / 1e6)
  }
}
