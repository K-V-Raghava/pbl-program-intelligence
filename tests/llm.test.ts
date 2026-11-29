import { describe, expect, it, vi } from "vitest";
import { buildFactSheet } from "@/domain/factsheet";
import { generateReport } from "@/domain/narrative/generate";
import { createLlmProvider } from "@/server/llm-provider";
import { dataset } from "./fixtures";

const d = dataset();
const sheet = buildFactSheet(
  { records: d.records, months: d.months, grants: d.grants, finance: d.finance, reports: d.grantReports, evidence: d.evidence },
  "GRANT_BB_2025",
  "2025-09",
);

/** A stand-in for the Anthropic client: no network, no cost. */
function fakeClient(response: object) {
  const parse = vi.fn().mockResolvedValue(response);
  return { client: { beta: { messages: { parse } } } as never, parse };
}

describe("LLM provider", () => {
  it("sends only the fact sheet, never the shipped draft text, and asks for structured output", async () => {
    const { client, parse } = fakeClient({
      stop_reason: "end_turn",
      model: "claude-opus-5-5",
      parsed_output: { sections: [{ heading: "Progress", sentences: [{ text: "Attendance was 65.8% of possible student-sessions.", citations: ["ATT_RATE"], kind: "fact" }] }] },
    });
    const r = await generateReport(sheet, createLlmProvider(client, new Map()));
    const req = parse.mock.calls[0][0];
    const content = req.messages[0].content as string;
    expect(content).toContain('"id":"ATT_RATE"');
    expect(content).not.toContain("Core indicators are on track");
    expect(req.output_config.format).toBeDefined();
    expect(req.fallbacks).toBe("default");
    expect(r.narrative.provider).toBe("llm");
    expect(r.fallback).toBeNull();
  });

  it("falls back to the template when the model claims something the facts contradict", async () => {
    const { client } = fakeClient({
      stop_reason: "end_turn",
      model: "claude-opus-5-5",
      parsed_output: { sections: [{ heading: "Risks", sentences: [{ text: "Core indicators are on track.", citations: ["STATUS"], kind: "fact" }] }] },
    });
    const r = await generateReport(sheet, createLlmProvider(client, new Map()));
    expect(r.narrative.provider).toBe("template");
    expect(r.fallback?.rejected?.validation.issues[0].code).toBe("STATUS_CONTRADICTION");
  });

  it("falls back when the model declines", async () => {
    const { client } = fakeClient({ stop_reason: "refusal", model: "claude-opus-5-5", parsed_output: null });
    const r = await generateReport(sheet, createLlmProvider(client, new Map()));
    expect(r.narrative.provider).toBe("template");
    expect(r.fallback?.reason).toMatch(/declined/);
  });
});
