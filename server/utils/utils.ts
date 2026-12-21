export const getPercentage = (value: number, total: number) => {
  const percentage = (value * 100) / total;
  if (isFinite(percentage)) {
    return percentage;
  }
  return 0;
};
