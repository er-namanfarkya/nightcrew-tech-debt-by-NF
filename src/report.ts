import { atomicWrite } from "./storage.js";
import type { Checkpoint } from "./types.js";

export function renderMorningReport(state: Checkpoint): string {
  const counts = state.issues.reduce<Record<string, number>>((result, issue) => {
    result[issue.status] = (result[issue.status] ?? 0) + 1;
    return result;
  }, {});
  const lines = [
    "# NightCrew morning report",
    "",
    `Updated: ${state.updatedAt}`,
    `Cycle: ${state.cycle}`,
    `Workflow position: ${state.currentStep}`,
    `Resumes recorded: ${state.resumeCount}`,
    `Last crash: ${state.lastCrash ?? "none recorded"}`,
    "",
    "## Gate status",
    state.gate
      ? `- Build: ${state.gate.build ? "PASS" : "FAIL"}; tests: ${state.gate.test ? "PASS" : "FAIL"} (${state.gate.checkedAt})\n- Detail: ${state.gate.detail}`
      : "- Not run yet.",
    "",
    "## Issue outcomes",
    `- Discovered: ${state.issues.length}`,
    `- Ready for approval: ${counts.ready_for_approval ?? 0}`,
    `- Needs human review: ${counts.needs_human_review ?? 0}`,
    `- Pending/in progress: ${(counts.pending ?? 0) + (counts.fixing ?? 0) + (counts.verifying ?? 0)}`,
    "",
    "Results describe recorded checks only. `ready_for_approval` means local gates passed; it is not an automatic merge.",
    "",
    "| Issue | Type | Status | Attempts | Detail |",
    "|---|---|---|---:|---|",
    ...state.issues.map((issue) => `| ${issue.key} | ${issue.type} | ${issue.status} | ${issue.attempts} | ${(issue.detail ?? issue.message).replace(/[|\r\n]/g, " ")} |`),
    ""
  ];
  return lines.join("\n");
}

export function updateMorningReport(path: string, state: Checkpoint): void {
  atomicWrite(path, renderMorningReport(state));
}
