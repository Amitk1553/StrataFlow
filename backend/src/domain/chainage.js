/** Check an integer metre position within a 20 km package, including both endpoints. */
export function assertMetres(metres) {
  if (!Number.isInteger(metres) || metres < 0 || metres > 20000) {
    throw new RangeError('Chainage must be an integer from 0 to 20000 metres.');
  }
}

/** Convert a km+mmm string such as "10+005" to integer metres. */
export function parseChainage(text) {
  if (typeof text !== 'string' || !/^(0|[1-9]\d?)\+\d{3}$/.test(text)) {
    throw new TypeError('Expected chainage in km+mmm format, for example 10+005.');
  }
  const [km, remainder] = text.split('+').map(Number);
  const metres = km * 1000 + remainder;
  assertMetres(metres);
  return metres;
}

/** Format integer metres as km+mmm, including leading zeroes in the metre part. */
export function formatChainage(metres) {
  assertMetres(metres);
  return Math.floor(metres / 1000) + '+' + String(metres % 1000).padStart(3, '0');
}
