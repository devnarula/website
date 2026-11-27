/**
 * Formats a `YYYY-MM-DD` date. Always uses UTC so the server-rendered and
 * client-rendered output match, and the day never shifts with the reader's
 * timezone.
 */
export function formatDate(isoDate: string, style: 'long' | 'short' = 'long'): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: style,
    day: 'numeric',
    ...(style === 'long' && { year: 'numeric' }),
  });
}
