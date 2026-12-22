import { resolve } from "node:path";
import { omegaHandoffTarget, omegaRoleId, type NightCrewRole } from "./agents/team.js";
import { fixIssue } from "./agents/fixer.js";
import { scout } from "./agents/scout.js";
import { verifyIssue } from "./agents/verifier.js";
import { completedIssueKeys, flushWorkflowMemory } from "./memory.js";
import { updateMorningReport } from "./report.js";
import { appendLog, loadCheckpoint, saveCheckpoint } from "./storage.js";
import { emptyCheckpoint, type Checkpoint, type DebtIssue } from "./types.js";
import type { FixResult } from "./agents/fixer.js";
import type { GateResult } from "./agents/verifier.js";

export interface WorkflowOptions {
  root?: string;
  resume?: boolean;
  scoutFn?: typeof scout;
  fixFn?: (issue: DebtIssue) => Promise<FixResult>;
  verifyFn?: (issue: DebtIssue) => Promise<GateResult>;
}

function roleForStep(step: Checkpoint["currentStep"]): NightCrewRole {
  return step === "complete" ? "verifier" : step;
}

export async function runCycle(options: WorkflowOptions = {}): Promise<Checkpoint> {
  const root = resolve(options.root ?? process.cwd());
  const checkpointPath = resolve(root, "state/checkpoint.json");
  const logPath = resolve(root, "runs/night-shift.log");
  const reportPath = resolve(root, "reports/morning-report.md");
  const scoutFn = options.scoutFn ?? scout;
  const fixFn = options.fixFn ?? fixIssue;
  const verifyFn = options.verifyFn ?? verifyIssue;
  let state = options.resume ? loadCheckpoint(checkpointPath) : undefined;
  if (options.resume && state) {
    state.resumeCount += 1;
    appendLog(logPath, "workflow", "resume", "ok", `resuming at ${state.currentStep}`);
  }
  state ??= emptyCheckpoint();
  state.cycle += 1;
  const persist = async (): Promise<void> => {
    saveCheckpoint(checkpointPath, state);
    updateMorningReport(reportPath, state);
    await flushWorkflowMemory(root, state, roleForStep(state.currentStep));
  };
  appendLog(logPath, omegaRoleId("scout"), "cycle", "started", `cycle=${state.cycle} step=${state.currentStep}`);

  try {
    await persist();
    if (state.currentStep === "scout") {
      appendLog(logPath, omegaRoleId("scout"), "discover", "started", "querying SonarQube Cloud");
      const result = await scoutFn();
      const completed = await completedIssueKeys(root);
      state.issues = result.issues.map((issue) => completed.has(issue.key)
        ? { ...issue, status: "ready_for_approval", detail: "Previously completed and remembered by Omega memory; skipped" }
        : issue);
      if (result.healthCheck) {
        state.gate = { build: !result.healthCheck.includes("build: FAIL"), test: !result.healthCheck.includes("sandbox:check: FAIL"), checkedAt: new Date().toISOString(), detail: result.healthCheck };
      }
      state.currentStep = state.issues.some((issue) => issue.status === "pending") ? omegaHandoffTarget("scout") : "complete";
      appendLog(logPath, omegaRoleId("scout"), "discover", "ok", `queued=${state.issues.length}${result.healthCheck ? ` health=${result.healthCheck}` : ""}`);
      await persist();
    }

    while (state.currentStep === "fixer" || state.currentStep === "verifier") {
      if (state.currentStep === "fixer") {
        const issue = state.issues.find((item) => item.status === "pending" || item.status === "fixing");
        if (!issue) { state.currentStep = "complete"; await persist(); break; }
        issue.status = "fixing";
        issue.attempts += 1;
        await persist();
        appendLog(logPath, omegaRoleId("fixer"), issue.key, "started", `attempt=${issue.attempts}`);
        const result = await fixFn(issue);
        issue.branch = result.branch;
        issue.worktree = result.worktree;
        issue.detail = result.detail;
        issue.status = result.ok ? "verifying" : "needs_human_review";
        state.currentStep = result.ok ? omegaHandoffTarget("fixer") : "fixer";
        appendLog(logPath, omegaRoleId("fixer"), issue.key, result.ok ? "ok" : "failed", result.detail);
        await persist();
        if (!result.ok) continue;
      }
      if (state.currentStep === "verifier") {
        const issue = state.issues.find((item) => item.status === "verifying");
        if (!issue) { state.currentStep = "fixer"; await persist(); continue; }
        appendLog(logPath, omegaRoleId("verifier"), issue.key, "started", "running npm test and npm run build");
        const gate = await verifyFn(issue);
        state.gate = { build: gate.build, test: gate.test, checkedAt: new Date().toISOString(), detail: gate.detail };
        issue.status = gate.passed ? "ready_for_approval" : "needs_human_review";
        issue.detail = gate.detail;
        state.currentStep = "fixer";
        appendLog(logPath, omegaRoleId("verifier"), issue.key, gate.passed ? "passed" : "failed", gate.detail);
        await persist();
      }
    }
    state.currentStep = "complete";
    appendLog(logPath, omegaRoleId("verifier"), "cycle", "complete", `cycle=${state.cycle}`);
    await persist();
    return state;
  } catch (error) {
    state.lastCrash = error instanceof Error ? error.message : String(error);
    appendLog(logPath, omegaRoleId(roleForStep(state.currentStep)), state.currentStep, "crashed", state.lastCrash);
    saveCheckpoint(checkpointPath, state);
    updateMorningReport(reportPath, state);
    throw error;
  }
}
