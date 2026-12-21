import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { loadEnvFile } from "./env.js";

const temporary: string[] = [];
afterEach(async () => { await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true }))); });

async function envFile(contents: string): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "nightcrew-env-"));
  temporary.push(directory);
  const path = join(directory, ".env");
  await writeFile(path, contents, "utf8");
  return path;
}

describe("zero-dependency .env loading", () => {
  it("parses values without overwriting values already in the environment", async () => {
    const path = await envFile("# example\nexport SONAR_ORG = 'night crew'\nSONAR_TOKEN=not-logged\nINLINE=value # comment\nBAD-KEY=nope\n");
    const target: NodeJS.ProcessEnv = { SONAR_TOKEN: "pre-set" };
    expect(loadEnvFile(path, target)).toBe(2);
    expect(target).toMatchObject({ SONAR_ORG: "night crew", SONAR_TOKEN: "pre-set", INLINE: "value" });
  });

  it("ignores a missing .env file", () => {
    expect(loadEnvFile(join(tmpdir(), "nightcrew-definitely-missing.env"), {})).toBe(0);
  });
});
