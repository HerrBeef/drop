/**
 * Shared composable for locale-aware byte formatting.
 *
 * Uses the built-in Intl.NumberFormat API for locale-aware number
 * formatting (decimal separators, digit grouping, etc.).
 * Works in all environments: server, desktop, and Android.
 */

export function useFormatBytes() {
  const formatNumber = (value: number, fractionDigits = 2): string =>
    new Intl.NumberFormat(undefined, {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(value);

  const formatInteger = (value: number): string =>
    new Intl.NumberFormat(undefined).format(value);

  return (bytes: number): string => {
    if (bytes < 1024) {
      return `${formatInteger(bytes)} B`;
    }
    if (bytes < 1024 ** 2) {
      return `${formatNumber(bytes / 1024)} KiB`;
    }
    if (bytes < 1024 ** 3) {
      return `${formatNumber(bytes / 1024 ** 2)} MiB`;
    }
    if (bytes < 1024 ** 4) {
      return `${formatNumber(bytes / 1024 ** 3)} GiB`;
    }
    return `${formatNumber(bytes / 1024 ** 4)} TiB`;
  };
}

/**
 * Format a plain number with locale-aware grouping.
 */
export function useFormatNumber() {
  return (value: number, options?: Intl.NumberFormatOptions): string =>
    new Intl.NumberFormat(undefined, options).format(value);
}
