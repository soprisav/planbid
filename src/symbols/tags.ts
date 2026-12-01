/** Next auto tag for a prefix, e.g. SPK-01, SPK-02 … (`digits` wide, more after that). */
export function nextTag(prefix: string, existing: readonly string[], digits = 2): string {
  const re = new RegExp(`^${prefix.replace(/[^A-Z0-9]/g, '')}-(\\d+)$`);
  let max = 0;
  for (const t of existing) {
    const m = re.exec(t);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${prefix}-${String(max + 1).padStart(digits, '0')}`;
}
