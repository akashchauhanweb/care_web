// Turn a camelCase domain object into the snake_case body the API expects. Drops the id key and any
// undefined fields (the server reads an absent optional as null). Used where the request body mirrors the
// domain row field-for-field (the catalogs, ships, cabins, restaurants).
export function toSnake(obj: Record<string, unknown>, dropKey?: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k in obj) {
    if (k === dropKey || obj[k] === undefined) continue;
    out[k.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase())] = obj[k];
  }
  return out;
}
