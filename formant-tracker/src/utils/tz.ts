/** Minutes to add to UTC to get the user's local time (inverse of getTimezoneOffset). */
export const getTzOffsetMinutes = (): number =>
  -new Date().getTimezoneOffset();