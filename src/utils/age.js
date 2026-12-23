// Age helpers for the investor profile (the backend has the same logic in backend/utils/age.js).
//
// Dates of birth are plain calendar days ("1998-05-14"), and "today" is read in UTC, exactly like the
// server does, so the browser and the server always agree on a person's age and on what "in the past"
// means (even for users whose clock is ahead of UTC, such as in India).

const pad = (number) => String(number).padStart(2, '0')

// A moment -> its UTC calendar day as "YYYY-MM-DD"
export const utcDateString = (date) =>
  `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`

// The earliest date of birth the app accepts
export const EARLIEST_BIRTH_DATE = '1900-01-01'

// The latest date of birth the app accepts: yesterday (a date of birth must be in the past)
export const latestBirthDate = (now = new Date()) => {
  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1))
  return utcDateString(yesterday)
}

// Is "2026-02-30" a real calendar day? (Date quietly turns it into 2 March, so compare it back.)
export function isRealDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const [year, month, day] = text.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

// Age in completed years. dateOfBirth: "YYYY-MM-DD" or a full ISO string such as "1998-05-14T00:00:00.000Z".
//   calculateAge('1998-05-14', new Date('2026-05-13')) -> 27   (birthday not reached yet)
//   calculateAge('1998-05-14', new Date('2026-05-14')) -> 28
export function calculateAge(dateOfBirth, now = new Date()) {
  const [year, month, day] = String(dateOfBirth).slice(0, 10).split('-').map(Number)
  let age = now.getUTCFullYear() - year
  const birthdayNotReached = now.getUTCMonth() + 1 < month || (now.getUTCMonth() + 1 === month && now.getUTCDate() < day)
  if (birthdayNotReached) age -= 1
  return age
}
