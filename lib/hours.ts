// Hours rule (same in all three apps, no exceptions):
// hours = (end - start) - mealHours, rounded to the nearest 0.25.
// Times are 24-hour HH:MM. Meal defaults to 0.5.

// "09:00" -> minutes since midnight. Returns null for a bad value.
export function parseTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

// Round a number of hours to the nearest quarter hour.
export function roundQuarter(hours: number): number {
  return Math.round(hours * 4) / 4;
}

// Hours from in/out punches and meal time. Null when times are missing or bad.
export function computeHours(
  startTime: string | null | undefined,
  endTime: string | null | undefined,
  mealHours: number | null | undefined
): number | null {
  const start = parseTime(startTime);
  const end = parseTime(endTime);
  if (start === null || end === null) return null;
  const meal = mealHours === null || mealHours === undefined ? 0.5 : mealHours;
  return roundQuarter((end - start) / 60 - meal);
}

// Money helper: two decimals, e.g. 14619 -> "14,619.00".
export function money(n: number): string {
  return n.toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
