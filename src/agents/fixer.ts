import { execFile as execFileCallback, spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { DebtIssue } from "../types.js";
const execFile = promisify(execFileCallback);

export interface FixResult { ok: boolean; branch?: string; worktree?: string; detail: string; }
function safeId(value: string): string { return value.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 48); }

async function runPrompt(prompt: string, cwd: string, timeoutMs = 10 * 60_000): Promise<void> {
  const command = process.env.TIRION_BIN || "tirion";
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, ["--prompt", prompt], { cwd, shell: process.platform === "win32", stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    child.stdout?.on("data", (chunk: Buffer) => { stdout = `${stdout}${chunk}`.slice(-8000); });
    child.stderr?.on("data", (chunk: Buffer) => { stderr = `${stderr}${chunk}`.slice(-8000); });
    child.once("error", (error) => { clearTimeout(timer); reject(new Error(`Could not launch ${command}: ${error.message}`)); });
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${command} failed (exit=${code}, signal=${signal}); stdout=${stdout}; stderr=${stderr}`));
    });
  });
}

export async function fixIssue(issue: DebtIssue, workspaceRoot = process.cwd()): Promise<FixResult> {
  const branch = `nightcrew/${safeId(issue.key)}`;
  const worktreeRoot = join(workspaceRoot, ".nightcrew-worktrees");
  await mkdir(worktreeRoot, { recursive: true });
  const worktree = await mkdtemp(join(worktreeRoot, "issue-"));
  // Use a separate Git worktree based on HEAD; never run Tirion in the operator's working tree.
  await rm(worktree, { recursive: true, force: true });
  const branchName = `${branch}-${Date.now()}`;
  try {
    await execFile("git", ["worktree", "add", "-b", branchName, worktree, "HEAD"], { cwd: workspaceRoot, timeout: 60_000 });
    // Overlay the live project (including uncommitted source) without copying Git metadata or dependencies.
    await cp(workspaceRoot, worktree, {
      recursive: true,
      force: true,
      filter: (source) => {
        const relative = source.slice(workspaceRoot.length).replace(/^[\\/]+/, "");
        const first = relative.split(/[\\/]/)[0];
        return ![".git", "node_modules", "dist", ".nightcrew-worktrees"].includes(first ?? "");
      }
    });
    const prompt = [
      "Make one minimal, targeted fix for this SonarQube issue in the current safe worktree.",
      "Do not change unrelated files, do not commit, and do not push. Preserve existing behavior outside the issue.",
      `Issue ${issue.key} (${issue.type}, ${issue.severity}): ${issue.message}`,
      `Component: ${issue.component}${issue.line ? `:${issue.line}` : ""}`,
      "Run the relevant local tests and summarize changed files and checks."
    ].join("\n");
    let lastError = "unknown error";
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        await runPrompt(prompt, worktree);
        const { stdout } = await execFile("git", ["status", "--short"], { cwd: worktree });
        return { ok: true, branch: branchName, worktree, detail: stdout.trim() || "Tirion exited successfully; no tracked diff detected" };
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        if (attempt === 3) break;
      }
    }
    return { ok: false, branch: branchName, worktree, detail: `Tirion failed after 2 retries: ${lastError}` };
  } catch (error) {
    return { ok: false, branch: branchName, worktree, detail: error instanceof Error ? error.message : String(error) };
  }
}

export async function discardWorktree(worktree: string, cwd = process.cwd()): Promise<void> {
  try { await execFile("git", ["worktree", "remove", "--force", worktree], { cwd, timeout: 60_000 }); }
  catch (error) { throw new Error(`Could not safely remove failed patch worktree ${worktree}: ${String(error)}`); }
}
