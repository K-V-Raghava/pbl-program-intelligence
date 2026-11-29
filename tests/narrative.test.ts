import { describe, expect, it } from "vitest";
import { buildFactSheet } from "@/domain/factsheet";
import { generateReport, type NarrativeProvider } from "@/domain/narrative/generate";
import { narrativeToMarkdown, templateNarrative } from "@/domain/narrative/template";
import type { Narrative } from "@/domain/narrative/types";
import { validateNarrative, validateText } from "@/domain/narrative/validate";
import { dataset } from "./fixtures";

const d = dataset();
const input = { records: d.records, months: d.months, grants: d.grants, finance: d.finance, reports: d.grantReports, evidence: d.evidence };
const sheet = (grant: string, month: string) => buildFactSheet(input, grant, month);
const one = (text: string, citations: string[]): Narrative => ({ provider: "llm", sections: [{ heading: "t", sentences: [{ text, citations, kind: "fact" }] }] });

describe("fact sheet", () => {
  it("assembles reconciled facts for Grant AA, September", () => {
    const s = sheet("GRANT_AA_2025", "2025-09");
    expect(s.facts.PART_RATE.display).toBe("93.5%");
    expect(s.facts.ATT_RATE.display).toBe("59.5%");
    expect(s.facts.STATUS.value).toBe("At Risk");
    expect(s.facts.FIN_UTILISED.value).toBe(340);
    expect(s.facts.FIN_UNSPENT.value).toBe(85);
    expect(s.reconciliation.every((c) => c.ok)).toBe(true);
    expect(s.byDistrict[0].district).toBe("District S");
    expect(s.allowedNames.evidenceIds.sort()).toEqual(["MEDIA_AA_01", "NEWS_AA_01", "RECOG_AA_01"]);
  });

  it("has no change facts and no evidence in July", () => {
    const s = sheet("GRANT_BB_2025", "2025-07");
    expect(s.facts.PART_CHANGE).toBeUndefined();
    expect(s.evidence).toEqual([]);
    expect(s.caveats.join(" ")).toMatch(/No evidence assets are linked/);
  });
});

describe("template narrative", () => {
  it.each(d.grantReports.map((r) => [r.grantId, r.month] as const))("%s %s passes the claim check with no issues", (g, m) => {
    const s = sheet(g, m);
    const v = validateNarrative(templateNarrative(s), s);
    expect(v.issues).toEqual([]);
    expect(v.checked.numbers).toBeGreaterThan(10);
  });

  it("names the weakest district and the unspent balance at period end", () => {
    const text = narrativeToMarkdown(templateNarrative(sheet("GRANT_AA_2025", "2025-09")), sheet("GRANT_AA_2025", "2025-09"));
    expect(text).toContain("District S has the lowest attendance among covered districts at 42.2%");
    expect(text).toContain("85 units unspent");
    expect(text).toContain("### Sources");
  });

  it("says plainly when there is no evidence", () => {
    const text = narrativeToMarkdown(templateNarrative(sheet("GRANT_CC_2025", "2025-08")), sheet("GRANT_CC_2025", "2025-08"));
    expect(text).toContain("No evidence assets are linked for August 2025.");
  });

  it("marks interpretation separately from facts", () => {
    const n = templateNarrative(sheet("GRANT_AA_2025", "2025-09"));
    const focus = n.sections.find((s) => s.heading === "Focus for next month")!;
    expect(focus.sentences.every((s) => s.kind === "explanation")).toBe(true);
  });
});

describe("claim checker on the shipped draft text", () => {
  it("rejects 'Core indicators are on track' for BB and CC in September", () => {
    for (const g of ["GRANT_BB_2025", "GRANT_CC_2025"]) {
      const report = d.grantReports.find((r) => r.grantId === g && r.month === "2025-09")!;
      const v = validateText(report.draftReportText, sheet(g, "2025-09"));
      expect(v.ok).toBe(false);
      expect(v.issues[0].code).toBe("STATUS_CONTRADICTION");
      expect(v.issues[0].message).toMatch(/attendance is Behind/);
    }
  });

  it("accepts the other seven drafts", () => {
    const others = d.grantReports.filter((r) => !(r.month === "2025-09" && r.grantId !== "GRANT_AA_2025"));
    expect(others).toHaveLength(7);
    for (const r of others) expect(validateText(r.draftReportText, sheet(r.grantId, r.month)).ok).toBe(true);
  });

  it("warns, without failing, about BB August's double-rounded 84.5% (405 of 479 = 84.55%)", () => {
    const report = d.grantReports.find((r) => r.grantId === "GRANT_BB_2025" && r.month === "2025-08")!;
    const v = validateText(report.draftReportText, sheet("GRANT_BB_2025", "2025-08"));
    expect(v.ok).toBe(true);
    expect(v.issues).toMatchObject([{ severity: "warning", code: "ROUNDING_DIFFERS" }]);
    expect(v.issues[0].message).toContain("84.6%");
  });
});

describe("claim checker catches hallucinations", () => {
  const s = sheet("GRANT_AA_2025", "2025-09");

  it.each([
    ["a number not in the facts", "Participation reached 97.0% this month.", ["PART_RATE"], "NUMBER_NOT_IN_CITED_FACTS"],
    ["a real number cited against the wrong fact", "Participation reached 59.5% this month.", ["PART_RATE"], "NUMBER_NOT_IN_CITED_FACTS"],
    ["the wrong direction", "Attendance fell 6.9pp since August.", ["ATT_CHANGE"], "WRONG_DIRECTION"],
    ["a district outside the grant", "District AA saw strong attendance.", [], "UNKNOWN_DISTRICT"],
    ["another grant's evidence", "See MEDIA_BB_01 for classroom photos.", [], "UNKNOWN_EVIDENCE"],
    ["a block the facts never mention", "Block 007 needs a visit.", [], "UNSUPPORTED_ENTITY"],
    ["a status that contradicts the risk engine", "Overall status is On Track.", ["STATUS"], "STATUS_CONTRADICTION"],
    ["an uncited figure", "Attendance reached 59.5% of sessions.", [], "MISSING_CITATION"],
    ["a made-up citation", "Attendance is improving.", ["ATT_TREND"], "UNKNOWN_CITATION"],
    ["another donor", "Donor BB funded these schools.", [], "WRONG_GRANT"],
  ])("rejects %s", (_name, text, citations, code) => {
    const v = validateNarrative(one(text, citations as string[]), s);
    expect(v.ok).toBe(false);
    expect(v.issues.map((i) => i.code)).toContain(code);
  });

  it("treats an exact evidence title in quotes as a reference, but checks invented quotes", () => {
    const july = sheet("GRANT_AA_2025", "2025-07");
    const sep = sheet("GRANT_AA_2025", "2025-09");
    const quoted = "NEWS_AA_01 is titled “PBL classroom practices show steady improvement”.";
    expect(validateNarrative(one(quoted, ["NEWS_AA_01"]), sep).ok).toBe(true);
    expect(validateText("Teachers said “attendance improved sharply”.", july).issues.map((i) => i.code)).toContain("UNSUPPORTED_TREND");
  });

  it("rejects improvement claims when there is no earlier month to compare", () => {
    const v = validateText("PBL classroom practices show steady improvement.", sheet("GRANT_AA_2025", "2025-07"));
    expect(v.issues.map((i) => i.code)).toContain("UNSUPPORTED_TREND");
  });
});

describe("generateReport", () => {
  const s = sheet("GRANT_AA_2025", "2025-09");

  it("uses the template when AI is off", async () => {
    const r = await generateReport(s, null);
    expect(r.narrative.provider).toBe("template");
    expect(r.validation.ok).toBe(true);
    expect(r.fallback).toBeNull();
  });

  it("falls back to the template when the AI output fails the claim check", async () => {
    const liar: NarrativeProvider = { name: "Test LLM", generate: async () => one("Attendance reached 75.0% this month.", ["ATT_RATE"]) };
    const r = await generateReport(s, liar);
    expect(r.narrative.provider).toBe("template");
    expect(r.fallback?.reason).toMatch(/failed the claim check/);
    expect(r.fallback?.rejected?.validation.ok).toBe(false);
  });

  it("falls back when the provider throws", async () => {
    const down: NarrativeProvider = { name: "Test LLM", generate: async () => Promise.reject(new Error("timeout")) };
    const r = await generateReport(s, down);
    expect(r.fallback?.reason).toMatch(/could not be reached \(timeout\)/);
    expect(r.validation.ok).toBe(true);
  });

  it("keeps a valid AI narrative", async () => {
    const good: NarrativeProvider = { name: "Test LLM", generate: async () => one("Attendance was 59.5% of possible student-sessions.", ["ATT_RATE"]) };
    const r = await generateReport(s, good);
    expect(r.narrative.provider).toBe("llm");
    expect(r.fallback).toBeNull();
  });
});
