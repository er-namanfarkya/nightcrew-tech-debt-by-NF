import type { AgentSpec } from "@future-agi/omega-core";
import { agent, createOmega } from "@future-agi/omega-sdk";

export type NightCrewRole = "scout" | "fixer" | "verifier";

const scoutAgent = agent({
  id: "scout",
  name: "NightCrew Scout",
  description: "Discovers low-risk SonarQube issues and hands the queue to the Fixer.",
  instructions: "Collect and prioritize open low-risk CODE_SMELL and minor BUG issues. Never include security hotspots.",
  model: "echo",
  tools: [],
  handoffs: ["fixer"]
});

const fixerAgent = agent({
  id: "fixer",
  name: "NightCrew Fixer",
  description: "Requests minimal fixes in an isolated Git worktree and hands patches to the Verifier.",
  instructions: "Make one minimal fix in the supplied safe worktree. Do not commit, push, or change unrelated files.",
  model: "echo",
  tools: [],
  handoffs: ["verifier"]
});

const verifierAgent = agent({
  id: "verifier",
  name: "NightCrew Verifier and Reporter",
  description: "Runs local gates, records approval readiness, and reports outcomes.",
  instructions: "Run the configured test and build gates. Failed patches need human review; passing patches are only ready for approval.",
  model: "echo",
  tools: [],
  handoffs: ["scout"]
});

const agents = [scoutAgent, fixerAgent, verifierAgent] as const;
export const nightCrewSpecs: readonly AgentSpec[] = agents.map(({ spec }) => spec);

// Omega owns the canonical role registry and declared handoff routes used by workflow.ts.
export const nightCrewApp = createOmega({ agents, defaultAgent: "scout" });

export function omegaRoleId(role: NightCrewRole): string {
  return nightCrewApp.getAgent(role).id;
}

export function omegaHandoffTarget(role: NightCrewRole): NightCrewRole {
  const target = nightCrewApp.getAgent(role).handoffs?.[0];
  if (target !== "scout" && target !== "fixer" && target !== "verifier") {
    throw new Error(`NightCrew Omega role ${role} has no registered handoff target`);
  }
  return target;
}
