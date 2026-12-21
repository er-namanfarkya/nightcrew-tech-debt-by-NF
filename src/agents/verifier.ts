import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { discardWorktree } from "./fixer.js";
import type { DebtIssue } from "../types.js";

const exec = promisify(execFile);
export interface GateResult { passed: boolean; build: boolean; test: boolean; detail: string; }

export async function runGates(cwd: string): Promise<GateResult> {
  const outcomes: { name: string; passed: boolean; detail: string }[] = [];
  for (const name of ["test", "build"]) {
    try {
      const { stdout, stderr } = await exec("npm", ["run", name], { cwd, timeout: 180_000, maxBuffer: 2 * 1024 * 1024 });
      outcomes.push({ name, passed: true, detail: `${name}: PASS ${(stdout + stderr).trim().slice(-300)}` });
    } catch (error) {
      const failure = error as Error & { stdout?: string; stderr?: string; code?: number };
      outcomes.push({ name, passed: false, detail: `${name}: FAIL (exit ${failure.code ?? "unknown"}) ${failure.stderr ?? failure.stdout ?? failure.message}` });
    }
  }
  const test = outcomes.find((item) => item.name === "test")?.passed ?? false;
  const build = outcomes.find((item) => item.name === "build")?.passed ?? false;
  return { passed: test && build, test, build, detail: outcomes.map((item) => item.detail).join(" | ") };
}

export async function verifyIssue(issue: DebtIssue, projectRoot = process.cwd()): Promise<GateResult> {
  if (!issue.worktree) return { passed: false, build: false, test: false, detail: "No safe worktree was recorded; refusing to claim verification" };
  const result = await runGates(issue.worktree);
  if (!result.passed) {
    try {
      await discardWorktree(issue.worktree, projectRoot);
      return { ...result, detail: `${result.detail} | Failing worktree reverted/removed` };
    } catch (error) {
      return { ...result, detail: `${result.detail} | Automatic revert failed: ${String(error)}` };
    }
  }
  return result;
}
