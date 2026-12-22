export function normalizeLabel(value: string): string {
 let result = value
  .trim()
  .toLocaleLowerCase("en-US")
  .replace(/[^a-z0-9]+/g, "-");

while (result.startsWith("-")) result = result.slice(1);
while (result.endsWith("-")) result = result.slice(0, -1);

return result;
}

export function summarizeText(value: string, maxLength = 160): string {
  const compact = value.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLength) return compact;
  if (maxLength < 4) return compact.slice(0, Math.max(0, maxLength));
  return `${compact.slice(0, maxLength - 3).trimEnd()}...`;
}
