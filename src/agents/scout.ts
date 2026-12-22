import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { DebtIssue } from "../types.js";

const exec = promisify(execFile);
interface SonarIssue {
  key: string; type: string; severity: string; message: string; component: string; line?: number;
}
interface SonarResponse { issues?: SonarIssue[]; paging?: { total?: number }; }

export async function fetchSonarIssues(env: NodeJS.ProcessEnv = process.env): Promise<DebtIssue[]> {
  const { SONAR_HOST_URL, SONAR_TOKEN, SONAR_ORG, SONAR_PROJECT_KEY } = env;
  if (!SONAR_HOST_URL || !SONAR_TOKEN || !SONAR_ORG || !SONAR_PROJECT_KEY) {
    throw new Error("Sonar configuration incomplete; set SONAR_HOST_URL, SONAR_TOKEN, SONAR_ORG, and SONAR_PROJECT_KEY");
  }
  const url = new URL("/api/issues/search", SONAR_HOST_URL);
  url.searchParams.set("organization", SONAR_ORG);
  url.searchParams.set("projects", SONAR_PROJECT_KEY);
  url.searchParams.set("statuses", "OPEN");
  url.searchParams.set("types", "CODE_SMELL,BUG");
  url.searchParams.set("severities", "INFO,MINOR");
  url.searchParams.set("ps", "500");
  const response = await fetch(url, {
    headers: { Authorization: `Basic ${Buffer.from(`${SONAR_TOKEN}:`).toString("base64")}` }
  });
  if (!response.ok) throw new Error(`SonarQube Cloud returned HTTP ${response.status}: ${await response.text()}`);
  const payload = await response.json() as SonarResponse;
  const candidates = payload.issues ?? [];
  if ((payload.paging?.total ?? candidates.length) > candidates.length) {
    throw new Error(`SonarQube has more than ${candidates.length} issues; refusing to save a partial queue`);
  }
  return candidates
    .filter((issue) => (issue.type === "CODE_SMELL" || issue.type === "BUG") && ["INFO", "MINOR"].includes(issue.severity))
    .map((issue) => ({ ...issue, type: issue.type as DebtIssue["type"], status: "pending", attempts: 0 }));
}

export async function runSandboxHealthCheck(): Promise<string> {
  const results: string[] = [];
  for (const args of [["run", "sandbox:check"], ["run", "build"]]) {
    try {
      const { stdout, stderr } = await exec("npm", args, { cwd: process.cwd(), timeout: 120_000, maxBuffer: 1024 * 1024 });
      results.push(`${args.join(" ")}: PASS${(stdout + stderr).trim() ? ` — ${(stdout + stderr).trim().slice(-500)}` : ""}`);
    } catch (error) {
      const failure = error as Error & { stdout?: string; stderr?: string; code?: number };
      results.push(`${args.join(" ")}: FAIL (exit ${failure.code ?? "unknown"}) ${failure.stderr ?? failure.message}`);
    }
  }
  return results.join("; ");
}

export async function scout(): Promise<{ issues: DebtIssue[]; healthCheck?: string }> {
  const issues = await fetchSonarIssues();
  if (issues.length > 0) return { issues };
  return { issues: [], healthCheck: await runSandboxHealthCheck() };
}
