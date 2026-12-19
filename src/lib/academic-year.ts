/**
 * Academic year helpers.
 * An academic year runs June -> May and is stored as "YYYY-YY" (e.g. "2026-27").
 */

export function getCurrentAcademicYear(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1; // 1-12
  const startYear = month >= 6 ? year : year - 1;
  return formatAcademicYear(startYear);
}

export function formatAcademicYear(startYear: number): string {
  const endYear = String((startYear + 1) % 100).padStart(2, "0");
  return `${startYear}-${endYear}`;
}

export function academicYearStart(year?: string | null): number {
  const parsed = parseInt(String(year || "").split("-")[0], 10);
  if (!Number.isNaN(parsed) && parsed > 1900) return parsed;
  return parseInt(getCurrentAcademicYear().split("-")[0], 10);
}

/** A missing/blank year is treated as the current academic year. */
export function normalizeAcademicYear(year?: string | null): string {
  const value = (year || "").trim();
  return value || getCurrentAcademicYear();
}

export function getNextAcademicYear(year?: string | null): string {
  return formatAcademicYear(academicYearStart(year) + 1);
}

/** Local date as YYYY-MM-DD (not UTC, so the date matches the user's calendar). */
export function getTodayDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** True when the given date/time is after today (local calendar date). */
export function isFutureDate(value?: string | null): boolean {
  if (!value) return false;
  const datePart = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return false;
    return getTodayDateString(parsed) > getTodayDateString();
  }
  return datePart > getTodayDateString();
}

/** True when the academic year is after the current academic year. */
export function isFutureAcademicYear(year?: string | null): boolean {
  return academicYearStart(year) > academicYearStart(getCurrentAcademicYear());
}

/** List academic year options around a base year. */
export function getAcademicYearOptions(base?: string | null, back = 1, forward = 3): string[] {
  const start = academicYearStart(base);
  const years = new Set<string>([getCurrentAcademicYear(), normalizeAcademicYear(base)]);
  for (let y = start - back; y <= start + forward; y++) {
    if (y > 1900) years.add(formatAcademicYear(y));
  }
  return Array.from(years).sort();
}
