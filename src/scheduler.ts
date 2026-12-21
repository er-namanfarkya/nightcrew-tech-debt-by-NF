import { setTimeout as sleep } from "node:timers/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { loadEnvFile } from "./env.js";
import { runCycle } from "./workflow.js";
import { appendLog, loadCheckpoint } from "./storage.js";

function flags(args: string[]): { once: boolean; resume: boolean; nightShift: boolean } {
  const allowed = new Set(["--once", "--resume", "--night-shift"]);
  for (const arg of args) if (!allowed.has(arg)) throw new Error(`Unknown option: ${arg}`);
  return { once: args.includes("--once"), resume: args.includes("--resume"), nightShift: args.includes("--night-shift") };
}

export async function main(args = process.argv.slice(2)): Promise<void> {
  loadEnvFile(resolve(process.cwd(), ".env"));
  const options = flags(args);
  const intervalMinutes = Number(process.env.CYCLE_INTERVAL_MINUTES ?? "15");
  if (!Number.isFinite(intervalMinutes) || intervalMinutes <= 0) throw new Error("CYCLE_INTERVAL_MINUTES must be a positive number");
  const logPath = "runs/night-shift.log";
  let stopping = false;
  let resumeNext = options.resume;
  let sleepController: AbortController | undefined;
  const stop = (signal: string): void => {
    if (stopping) return;
    stopping = true;
    sleepController?.abort();
    appendLog(logPath, "scheduler", "shutdown", "requested", `${signal}; finishing current step before exit`);
  };
  const onInt = (): void => stop("SIGINT");
  const onTerm = (): void => stop("SIGTERM");
  process.on("SIGINT", onInt);
  process.on("SIGTERM", onTerm);
  try {
    if (options.resume && !loadCheckpoint("state/checkpoint.json")) {
      appendLog(logPath, "scheduler", "resume", "empty", "no saved checkpoint; starting a new cycle");
    }
    do {
      await runCycle({ resume: resumeNext });
      resumeNext = false;
      if (!options.nightShift || options.once || stopping) break;
      sleepController = new AbortController();
      try { await sleep(intervalMinutes * 60_000, undefined, { signal: sleepController.signal }); }
      catch { if (!stopping) throw new Error("Night-shift interval wait failed"); }
      finally { sleepController = undefined; }
    } while (!stopping);
  } finally {
    process.off("SIGINT", onInt);
    process.off("SIGTERM", onTerm);
    appendLog(logPath, "scheduler", "shutdown", "complete", stopping ? "graceful stop" : "run finished");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    appendLog("runs/night-shift.log", "scheduler", "fatal", "failed", error instanceof Error ? error.message : String(error));
    console.error(error);
    process.exitCode = 1;
  });
}
