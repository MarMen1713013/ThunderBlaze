const number = new Intl.NumberFormat("it-IT", {maximumFractionDigits: 1});

export function bytes(amount: number) {
  const scale = amount < 1024 ? 0 : Math.min(3, Math.floor(Math.log2(amount) / 10));
  return number.format(amount / 1024 ** scale) + " " + ["B", "KiB", "MiB", "GiB"][scale];
}

export function duration(seconds: number) {
  if (seconds < 60) return seconds + " s";
  if (seconds < 3600) return Math.floor(seconds / 60) + " min " + seconds % 60 + " s";
  return Math.floor(seconds / 3600) + " h " + Math.floor(seconds % 3600 / 60) + " min";
}
