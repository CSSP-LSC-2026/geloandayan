import { isDateString } from './prompts'

// Publication month, not a relationship date. Volume 01 is December 2026;
// every following calendar month gets the next volume, including across years.
export const FIRST_EDITION = '2026-12-01'

export function monthlyEdition(date: string) {
  if (!isDateString(date)) throw new Error('An edition needs a valid calendar date.')
  const [year, month] = date.split('-').map(Number)
  const [firstYear, firstMonth] = FIRST_EDITION.split('-').map(Number)
  const number = Math.max(1, (year - firstYear) * 12 + month - firstMonth + 1)
  return {
    number,
    volume: String(number).padStart(2, '0'),
    month: new Date(`${date.slice(0, 7)}-01T12:00:00`).toLocaleDateString('en-PH', {
      month: 'long',
      year: 'numeric',
    }),
  }
}
