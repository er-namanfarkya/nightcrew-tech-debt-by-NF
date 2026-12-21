import { describe, expect, it } from "vitest";
import { normalizeLabel, summarizeText } from "./strings.js";

describe("sandbox string utilities", () => {
  it("normalizes labels to lowercase dash-separated text", () => {
    expect(normalizeLabel("  Null Pointer / BUG  ")).toBe("null-pointer-bug");
    expect(normalizeLabel("---")).toBe("");
  });

  it("summarizes whitespace and bounds long text", () => {
    expect(summarizeText(" a  small\n note ")).toBe("a small note");
    expect(summarizeText("abcdefgh", 6)).toBe("abc...");
    expect(summarizeText("abcdef", 2)).toBe("ab");
  });
});
