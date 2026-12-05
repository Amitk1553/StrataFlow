import { parse } from 'csv-parse/sync';
import { ApiError } from '../../middleware/errors.js';

export function readPlanCsv(text) {
  if (typeof text !== 'string') throw new ApiError(400, 'INVALID_CSV', 'Send a CSV file as text/csv.');
  let records;
  try {
    records = parse(text, { bom: true, trim: true, skip_empty_lines: true });
  } catch {
    throw new ApiError(400, 'INVALID_CSV', 'CSV quoting or column count is invalid.');
  }
  const header = records.shift();
  if (header?.length !== 3 || header.join(',') !== 'month,layer,km' || !records.length) {
    throw new ApiError(400, 'INVALID_CSV', 'Expected month,layer,km followed by at least one row.');
  }
  const seen = new Set();
  return records.map(([month, layer, km], i) => {
    if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month) || !layer || !/^\d+(\.\d{1,3})?$/.test(km) || Number(km) > 20) {
      throw new ApiError(400, 'INVALID_CSV', 'Invalid month, layer or km on data row ' + (i + 1));
    }
    const key = month + ':' + layer;
    if (seen.has(key)) throw new ApiError(400, 'INVALID_CSV', 'Duplicate month and layer: ' + key);
    seen.add(key);
    return { month, layer, km: Number(km) };
  });
}
