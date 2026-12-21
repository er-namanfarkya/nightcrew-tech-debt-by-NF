import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import type { Checkpoint } from "./types.js";

export const CHECKPOINT_PATH = "state/checkpoint.json";

export function atomicWrite(path: string, contents: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.${Date.now()}.tmp`;
  const fd = openSync(temporary, "wx", 0o600);
  try {
    writeSync(fd, contents, undefined, "utf8");
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(temporary, path);
}

export function saveCheckpoint(path: string, checkpoint: Checkpoint): void {
  checkpoint.updatedAt = new Date().toISOString();
  atomicWrite(path, `${JSON.stringify(checkpoint, null, 2)}\n`);
}

export function loadCheckpoint(path: string): Checkpoint | undefined {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Checkpoint;
    if (parsed.version !== 1 || !Array.isArray(parsed.issues)) {
      throw new Error(`Unsupported or malformed checkpoint: ${path}`);
    }
    return parsed;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export function appendLog(path: string, agent: string, step: string, status: string, detail: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const clean = detail.replace(/[\r\n|]+/g, " ").trim();
  const line = `${new Date().toISOString()} | ${agent} | ${step} | ${status} | ${clean}\n`;
  const fd = openSync(path, "a", 0o600);
  try { writeSync(fd, line, undefined, "utf8"); } finally { closeSync(fd); }
}
