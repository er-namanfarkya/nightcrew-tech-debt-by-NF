export type IssueStatus = "pending" | "fixing" | "verifying" | "ready_for_approval" | "needs_human_review";
export type WorkflowStep = "scout" | "fixer" | "verifier" | "complete";

export interface DebtIssue {
  key: string;
  type: "CODE_SMELL" | "BUG";
  severity: string;
  message: string;
  component: string;
  line?: number;
  status: IssueStatus;
  attempts: number;
  branch?: string;
  worktree?: string;
  detail?: string;
}

export interface Checkpoint {
  version: 1;
  cycle: number;
  updatedAt: string;
  currentStep: WorkflowStep;
  issues: DebtIssue[];
  lastCrash?: string;
  resumeCount: number;
  gate?: { build: boolean; test: boolean; checkedAt: string; detail: string };
}

export const emptyCheckpoint = (): Checkpoint => ({
  version: 1,
  cycle: 0,
  updatedAt: new Date().toISOString(),
  currentStep: "scout",
  issues: [],
  resumeCount: 0
});
