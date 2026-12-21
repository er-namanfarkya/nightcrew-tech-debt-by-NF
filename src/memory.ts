import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { InMemoryMemoryStore } from "@future-agi/omega-memory";
import type { MemoryRecord } from "@future-agi/omega-memory";
import { atomicWrite } from "./storage.js";
import type { Checkpoint, DebtIssue } from "./types.js";
import { omegaRoleId, type NightCrewRole } from "./agents/team.js";

const MEMORY_FILE = "state/nightcrew-memory.json";
interface LoadedMemory { path: string; store: InMemoryMemoryStore; }

async function loadMemory(root: string): Promise<LoadedMemory> {
  const path = resolve(root, MEMORY_FILE);
  await mkdir(dirname(path), { recursive: true });
  const store = new InMemoryMemoryStore({ readLog: false });
  let saved: MemoryRecord[] = [];
  try {
    saved = JSON.parse(readFileSync(path, "utf8")) as MemoryRecord[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  for (const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...record } of saved) {
    await store.put(record, { deduplicate: true });
  }
  return { path, store };
}

async function saveMemory(memory: LoadedMemory): Promise<void> {
  const records = await memory.store.list("global");
  atomicWrite(memory.path, `${JSON.stringify(records, null, 2)}\n`);
}

export async function completedIssueKeys(root: string): Promise<Set<string>> {
  const { store } = await loadMemory(root);
  const records = await store.list("global");
  return new Set(records
    .filter((record) => record.metadata?.nightcrew === "nightcrew" && record.metadata?.issueStatus === "ready_for_approval")
    .map((record) => record.metadata?.issueKey)
    .filter((key): key is string => typeof key === "string"));
}

export async function rememberWorkflowState(root: string, state: Checkpoint, role: NightCrewRole): Promise<void> {
  const memory = await loadMemory(root);
  const actorId = omegaRoleId(role);
  const common = {
    scope: "global" as const,
    kind: "episodic" as const,
    importance: 0.7,
    tags: ["nightcrew", "workflow", state.currentStep],
    metadata: {
      nightcrew: "nightcrew",
      recordType: "workflow-checkpoint",
      cycle: state.cycle,
      workflowStep: state.currentStep,
      actorId
    }
  };
  await memory.store.put({
    ...common,
    content: JSON.stringify({ cycle: state.cycle, step: state.currentStep, issueCount: state.issues.length, resumeCount: state.resumeCount, gate: state.gate?.detail ?? null })
  }, { deduplicate: true });

  for (const issue of state.issues) {
    const memoryIssue: Pick<DebtIssue, "key" | "type" | "severity" | "message" | "component" | "status" | "attempts" | "detail"> = issue;
    await memory.store.put({
      scope: "global",
      kind: issue.status === "ready_for_approval" ? "semantic" : "episodic",
      importance: issue.status === "ready_for_approval" ? 0.9 : 0.6,
      tags: ["nightcrew", "issue", issue.status],
      content: JSON.stringify(memoryIssue),
      metadata: {
        nightcrew: "nightcrew",
        recordType: "issue-state",
        issueKey: issue.key,
        issueStatus: issue.status,
        cycle: state.cycle,
        actorId
      }
    }, { deduplicate: true });
  }
  await saveMemory(memory);
}

export async function flushWorkflowMemory(root: string, state: Checkpoint, role: NightCrewRole): Promise<void> {
  await rememberWorkflowState(root, state, role);
}
