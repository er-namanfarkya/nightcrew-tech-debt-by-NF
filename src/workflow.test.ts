import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCycle } from "./workflow.js";
import { emptyCheckpoint } from "./types.js";
import { saveCheckpoint } from "./storage.js";
import { renderMorningReport } from "./report.js";
import { completedIssueKeys } from "./memory.js";

const temporary: string[] = [];
async function tempRoot(): Promise<string> {
  const root = await mkdtemp(join(process.cwd(), "node_modules", "nightcrew-test-"));
  temporary.push(root);
  return root;
}
afterEach(async () => { await Promise.all(temporary.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });

describe("checkpoint resume and reporting", () => {
  it("resumes at verifier without repeating the completed fixer work", async () => {
    const root = await tempRoot();
    const state = emptyCheckpoint();
    state.cycle = 3;
    state.currentStep = "verifier";
    state.issues = [{ key: "A-1", type: "BUG", severity: "MINOR", message: "bad edge", component: "src/x.ts", status: "verifying", attempts: 1 }];
    saveCheckpoint(join(root, "state/checkpoint.json"), state);
    let fixed = 0;
    let verified = 0;
    const result = await runCycle({
      root,
      resume: true,
      scoutFn: async () => { throw new Error("scout must not repeat"); },
      fixFn: async () => { fixed += 1; return { ok: true, detail: "unexpected" }; },
      verifyFn: async () => { verified += 1; return { passed: true, test: true, build: true, detail: "both gates passed" }; }
    });
    expect(fixed).toBe(0);
    expect(verified).toBe(1);
    expect(result.issues[0]?.status).toBe("ready_for_approval");
    expect(result.resumeCount).toBe(1);
    const saved = JSON.parse(await readFile(join(root, "state/checkpoint.json"), "utf8")) as typeof result;
    expect(saved.issues[0]?.status).toBe("ready_for_approval");
    expect(await completedIssueKeys(root)).toEqual(new Set(["A-1"]));
  });

  it("reports gate failures and human review honestly", () => {
    const state = emptyCheckpoint();
    state.currentStep = "complete";
    state.gate = { test: false, build: true, checkedAt: "2025-01-01T00:00:00.000Z", detail: "test: FAIL (exit 1)" };
    state.issues = [{ key: "B-2", type: "CODE_SMELL", severity: "INFO", message: "needs attention", component: "src/a.ts", status: "needs_human_review", attempts: 1, detail: "test: FAIL (exit 1)" }];
    const report = renderMorningReport(state);
    expect(report).toContain("Build: PASS; tests: FAIL");
    expect(report).toContain("Needs human review: 1");
    expect(report).toContain("test: FAIL");
    expect(report).toContain("not an automatic merge");
  });
});
