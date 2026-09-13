export function currentTaxYear(): number {
  const now = new Date();
  const month = now.getMonth();
  const day = now.getDate();
  const year = now.getFullYear();
  const isBeforeApril6 = month < 3 || (month === 3 && day < 6);
  return isBeforeApril6 ? year : year + 1;
}

export function taxYearOptions(): Array<{ value: number; label: string }> {
  const current = currentTaxYear();
  const options: Array<{ value: number; label: string }> = [];
  for (let y = current; y > current - 5; y--) {
    options.push({ value: y, label: `${y - 1}/${String(y).slice(2)}` });
  }
  return options;
}

export function pct(value: number, total: number): string {
  if (total === 0) return "0%";
  return `${((value / total) * 100).toFixed(1)}%`;
}
