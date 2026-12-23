// Age in COMPLETED years, calculated from calendar dates in UTC (the same way dates of birth are stored:
// midnight UTC of the chosen day, so the day never shifts with the server's time zone).
//
//   calculateAge('1998-05-14', new Date('2026-05-13')) -> 27   (birthday not reached yet)
//   calculateAge('1998-05-14', new Date('2026-05-14')) -> 28
//
// dateOfBirth: a Date or anything `new Date()` understands.  now: the moment to measure against.
export function calculateAge(dateOfBirth, now = new Date()) {
  const birth = new Date(dateOfBirth)
  let age = now.getUTCFullYear() - birth.getUTCFullYear()
  const birthdayNotReached =
    now.getUTCMonth() < birth.getUTCMonth() ||
    (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() < birth.getUTCDate())
  if (birthdayNotReached) age -= 1
  return age
}
