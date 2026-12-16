const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * A build's ship text as a sortable date:
 * "20 Oct 2026, v0.3" -> "2026-10-20", "6 Dec 2026" -> "2026-12-06", "Oct 2026" -> "2026-10-01".
 * Returns '' when the text holds no month and year. Pure string maths, so the build's time zone never shifts a day.
 */
export function shipIso(text: string | undefined): string {
  const m = /(?:(\d{1,2})\s+)?([A-Za-z]{3})[a-z]*\s+(\d{4})/.exec(text ?? '');
  if (!m) return '';
  const month = MONTHS.indexOf(m[2].toLowerCase());
  if (month < 0) return '';
  return `${m[3]}-${String(month + 1).padStart(2, '0')}-${String(m[1] ?? 1).padStart(2, '0')}`;
}
