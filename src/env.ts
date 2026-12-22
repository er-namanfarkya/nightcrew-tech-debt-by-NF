import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function loadEnvFile(path = resolve(process.cwd(), ".env"), target: NodeJS.ProcessEnv = process.env): number {
  let contents: string;
  try {
    contents = readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw error;
  }

  let loaded = 0;
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const assignment = trimmed.startsWith("export ") ? trimmed.slice(7).trimStart() : trimmed;
    const equals = assignment.indexOf("=");
    if (equals < 1) continue;
    const key = assignment.slice(0, equals).trim();
    if (!KEY_PATTERN.test(key) || target[key] !== undefined) continue;

    let value = assignment.slice(equals + 1).trim();
    const quote = value[0];
    if ((quote === "'" || quote === '"') && value.endsWith(quote)) {
      value = value.slice(1, -1);
      if (quote === '"') value = value.replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\\\/g, "\\");
    } else {
    const commentIndex = value.indexOf("#");
      if (commentIndex !== -1 && commentIndex > 0 && /\s/.test(value[commentIndex - 1])) {
          value = value.slice(0, commentIndex);
      }
      value = value.trimEnd();
      
    }
    target[key] = value;
    loaded += 1;
  }
  return loaded;
}
