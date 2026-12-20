export function useFormatBytes() {
  const { n } = useI18n();

  const formatNumber = (value: number, fractionDigits = 2) =>
    n(value, {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    });

  return (bytes: number): string => {
    if (bytes < 1024) {
      return `${n(bytes)} B`;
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
