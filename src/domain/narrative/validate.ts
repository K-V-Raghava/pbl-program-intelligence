import type { IndicatorKey } from "../assess";
import type { Fact, FactSheet } from "../factsheet";
import type { Band } from "../types";
import type { Narrative } from "./types";

/**
 * Claim checker. Treats any report text (template output, LLM output, or the draft text shipped
 * in the source files) as untrusted and checks every claim it can recognise against the fact sheet:
 *
 *  - every number matches a fact (a cited fact, when the text carries citations)
 *  - percentage-point changes carry the right direction ("rose" vs "fell")
 *  - status words match the computed band of what they describe
 *  - "needs attention on X" lists only indicators that are actually below target
 *  - improvement language is backed by a positive change
 *  - districts, blocks, grants, donors and evidence IDs exist in this grant's fact sheet
 *  - dates match a date fact
 */
export interface ClaimIssue {
  sentence: number;
  severity: "error" | "warning";
  code: string;
  message: string;
  excerpt: string;
}

export interface ValidationResult {
  ok: boolean;
  issues: ClaimIssue[];
  checked: { sentences: number; numbers: number; statusClaims: number; entities: number };
}

const BAND_WORDS: Record<string, Band> = { "on track": "On Track", behind: "Behind", "at risk": "At Risk", critical: "Critical" };
const INDICATOR_WORDS: Array<[RegExp, IndicatorKey]> = [
  [/\b(participation|completion|ran pbl|running pbl)\b/i, "participation"],
  [/\bevidence\b/i, "evidence"],
  [/\battendance\b/i, "attendance"],
];
const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec";
const UP = /\b(rose|risen|increased|increase|improved|improvement|grew|gained|up|higher)\b/i;
const DOWN = /\b(fell|fallen|decreased|decrease|declined|decline|dropped|down|lower|worsened)\b/i;
const ACHIEVEMENT = /\b(improv\w*|progress(ed)?|growth|gains?|steady improvement|strengthened)\b/i;

interface Ctx {
  sheet: FactSheet;
  indicatorBand: Record<IndicatorKey, Band>;
  indicatorChange: Partial<Record<IndicatorKey, number>>;
}

function context(sheet: FactSheet): Ctx {
  const indicatorBand = Object.fromEntries(sheet.assessment.indicators.map((i) => [i.key, i.band])) as Record<IndicatorKey, Band>;
  const indicatorChange: Ctx["indicatorChange"] = {};
  for (const [key, id] of [["participation", "PART_CHANGE"], ["evidence", "EVID_CHANGE"], ["attendance", "ATT_CHANGE"]] as const) {
    const f = sheet.facts[id];
    if (f && typeof f.value === "number") indicatorChange[key] = f.value;
  }
  return { sheet, indicatorBand, indicatorChange };
}

function indicatorIn(text: string): IndicatorKey | null {
  let best: { key: IndicatorKey; at: number } | null = null;
  for (const [re, key] of INDICATOR_WORDS) {
    const all = [...text.matchAll(new RegExp(re.source, "gi"))];
    const last = all.at(-1);
    if (last && (best === null || last.index! > best.at)) best = { key, at: last.index! };
  }
  return best?.key ?? null;
}

/**
 * "exact": the stated number is the fact correctly rounded to the digits shown.
 * "rounding": off by at most 0.01pp more than that, which happens when a rate already rounded to
 * 4 decimals in the source file is rounded again (0.844467 → 0.8445 → "84.5%").
 */
function matchesFact(value: number, decimals: number, unit: string, f: Fact): "exact" | "rounding" | null {
  if (typeof f.value !== "number") return null;
  if (unit === "%" || unit === "pp") {
    if (unit === "%" && f.kind !== "rate") return null;
    if (unit === "pp" && f.kind !== "change") return null;
    const actual = (unit === "pp" ? Math.abs(f.value) : f.value) * 100;
    const diff = Math.abs(actual - value);
    const half = 0.5 * 10 ** -decimals + 1e-9;
    if (diff <= half) return "exact";
    if (diff <= half + 0.01) return "rounding";
    return null;
  }
  return (f.kind === "count" || f.kind === "units") && f.value === value ? "exact" : null;
}

function checkSentence(rawText: string, citations: string[] | null, ctx: Ctx, idx: number, out: ClaimIssue[], counts: ValidationResult["checked"]) {
  const { sheet } = ctx;
  // A quotation that exactly matches a recorded title or text fact (an evidence title, a report status)
  // is a reference, not a claim, so it is not checked as one. Any other quotation is checked normally.
  const quotable = new Set([
    ...sheet.evidence.map((e) => e.asset.title),
    ...Object.values(sheet.facts).filter((f) => f.kind === "text").map((f) => f.display),
  ]);
  const text = rawText.replace(/[“"]([^”"]+)[”"]/g, (whole, inner: string) => (quotable.has(inner) ? "“…”" : whole));
  const issue = (severity: ClaimIssue["severity"], code: string, message: string, excerpt = text) =>
    out.push({ sentence: idx, severity, code, message, excerpt: excerpt.length > 140 ? `${excerpt.slice(0, 137)}…` : excerpt });

  // Citations must resolve.
  const evidenceIds = new Set(sheet.allowedNames.evidenceIds);
  if (citations) {
    for (const c of citations) {
      if (!(c in sheet.facts) && !evidenceIds.has(c)) issue("error", "UNKNOWN_CITATION", `Cites "${c}", which is not in the fact sheet.`);
    }
  }
  const pool: Fact[] = citations ? citations.map((c) => sheet.facts[c]).filter(Boolean) : Object.values(sheet.facts);

  // Entities.
  for (const m of text.matchAll(/\bDistrict ([A-Z]{1,2})\b/g)) {
    counts.entities++;
    if (!sheet.allowedNames.districts.includes(m[0])) issue("error", "UNKNOWN_DISTRICT", `${m[0]} is not covered by ${sheet.grant.grantId}.`, m[0]);
  }
  for (const m of text.matchAll(/\bBlock \d+\b/g)) {
    counts.entities++;
    issue("error", "UNSUPPORTED_ENTITY", `"${m[0]}" is not in the grant fact sheet.`, m[0]);
  }
  for (const m of text.matchAll(/\b[A-Z]+_[A-Z]+_\d+\b/g)) {
    if (/^GRANT_/.test(m[0])) continue;
    counts.entities++;
    if (!evidenceIds.has(m[0])) issue("error", "UNKNOWN_EVIDENCE", `${m[0]} is not linked evidence for this grant and month.`, m[0]);
    else if (citations && !citations.includes(m[0])) issue("warning", "UNCITED_EVIDENCE", `${m[0]} is mentioned but not cited.`, m[0]);
  }
  const grantSuffix = sheet.grant.grantId.split("_")[1];
  for (const m of text.matchAll(/\b(?:GRANT_([A-Z]+)_\d{4}|Grant ([A-Z]{2})|Donor ([A-Z]{2}))\b/g)) {
    counts.entities++;
    if ((m[1] ?? m[2] ?? m[3]) !== grantSuffix) issue("error", "WRONG_GRANT", `"${m[0]}" refers to a different grant or donor.`, m[0]);
  }

  // Dates.
  const dateFacts = Object.values(sheet.facts).filter((f) => f.kind === "date").map((f) => f.display);
  for (const m of text.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)) {
    counts.entities++;
    if (!dateFacts.includes(m[0])) issue("error", "UNSUPPORTED_DATE", `Date ${m[0]} does not match any date fact.`, m[0]);
  }

  // Numbers: strip tokens that legitimately contain digits first.
  const cleaned = text
    .replace(/\b\d{4}-\d{2}(-\d{2})?\b/g, " ")
    .replace(new RegExp(`\\b(${MONTHS})\\.?\\s+\\d{4}\\b`, "g"), " ")
    .replace(/\bClass(es)?\s+[678](\s*(?:[–-]|,|and)\s*[678])*\b/g, " ")
    .replace(/\b[A-Z]+_[A-Z]+_\d+\b/g, " ")
    .replace(/\bBlock \d+\b/g, " ");
  const NUM = /(?<![\w.])(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)(\s?(?:%|pp\b|percentage points?\b))?/g;
  for (const m of cleaned.matchAll(NUM)) {
    counts.numbers++;
    const value = Number(m[1].replace(/,/g, ""));
    const decimals = m[1].includes(".") ? m[1].split(".")[1].length : 0;
    const unit = m[2] ? (m[2].trim().startsWith("%") ? "%" : "pp") : "";
    const match = pool.find((f) => matchesFact(value, decimals, unit, f) === "exact") ?? pool.find((f) => matchesFact(value, decimals, unit, f));
    if (match && matchesFact(value, decimals, unit, match) === "rounding") {
      issue("warning", "ROUNDING_DIFFERS", `${m[0].trim()} looks like the ${match.label} rounded twice; rounded once it is ${match.display}.`, m[0].trim());
    }
    if (!match) {
      issue(
        "error",
        citations ? "NUMBER_NOT_IN_CITED_FACTS" : "UNSUPPORTED_NUMBER",
        `${m[0].trim()} does not match ${citations ? "any fact this sentence cites" : "any computed fact"}.`,
        m[0].trim(),
      );
      continue;
    }
    if (unit === "pp" && typeof match.value === "number") {
      const before = cleaned.slice(Math.max(0, m.index! - 30), m.index!);
      const saysUp = UP.test(before);
      const saysDown = DOWN.test(before);
      if ((saysUp && match.value < 0) || (saysDown && match.value > 0)) {
        issue("error", "WRONG_DIRECTION", `Says ${saysUp ? "an increase" : "a decrease"} of ${m[0].trim()}, but ${match.label.toLowerCase()} is ${match.display}.`, m[0].trim());
      }
    }
  }

  // "Needs attention on X, Y": each must be below target; flag omissions as warnings.
  const attention = text.match(/needs attention on ([a-z ,]+?)(?:\.|$)/i);
  if (attention) {
    counts.statusClaims++;
    const listed = new Set<IndicatorKey>();
    for (const part of attention[1].split(/,|\band\b/)) {
      const key = indicatorIn(part);
      if (!key) continue;
      listed.add(key);
      if (ctx.indicatorBand[key] === "On Track") issue("error", "STATUS_CONTRADICTION", `Says ${key} needs attention, but it is On Track.`, attention[0]);
    }
    for (const [key, band] of Object.entries(ctx.indicatorBand) as [IndicatorKey, Band][]) {
      if (band !== "On Track" && band !== "No data" && !listed.has(key)) issue("warning", "OMITTED_GAP", `Does not mention ${key}, which is ${band}.`, attention[0]);
    }
  }

  // Status words.
  for (const m of text.matchAll(/\b(on track|behind|at risk|critical)\b/gi)) {
    const band = BAND_WORDS[m[1].toLowerCase()];
    const before = text.slice(0, m.index!);
    const after = text.slice(m.index! + m[0].length, m.index! + m[0].length + 20);
    if (/^\s*(threshold|target|band)/i.test(after)) continue;
    // A milestone's own status ("Evidence pack prepared: At Risk") is a recorded fact, not a band claim.
    if (sheet.milestones.some((ms) => ms.status.toLowerCase() === m[1].toLowerCase() && before.includes(ms.name))) continue;
    counts.statusClaims++;
    const clause = before.split(/[;:,]|\.\s/).at(-1) ?? before;
    if (/\b(all|core|key|every)\b[\w\s]*\bindicators?\b[\w\s]*$/i.test(clause)) {
      const off = (Object.entries(ctx.indicatorBand) as [IndicatorKey, Band][]).filter(([, b]) => b !== band);
      if (off.length) {
        issue(
          "error",
          "STATUS_CONTRADICTION",
          `Says the indicators are ${band}, but ${off.map(([k, b]) => `${k} is ${b}${k === "attendance" ? ` (${sheet.facts.ATT_RATE.display})` : ""}`).join("; ")}.`,
          `${clause.trim()} ${m[0]}`.trim(),
        );
      }
      continue;
    }
    if (/\b(status|grant|overall|programme|program)\b/i.test(clause) || !indicatorIn(clause)) {
      if (band !== sheet.assessment.status) issue("error", "STATUS_CONTRADICTION", `Says ${band}, but the computed status is ${sheet.assessment.status}.`, `${clause.trim()} ${m[0]}`.trim());
      continue;
    }
    const key = indicatorIn(clause)!;
    if (ctx.indicatorBand[key] !== band) {
      issue("error", "STATUS_CONTRADICTION", `Says ${key} is ${band}, but it is ${ctx.indicatorBand[key]}.`, `${clause.trim()} ${m[0]}`.trim());
    }
  }

  // Achievement language needs a positive change behind it.
  if (ACHIEVEMENT.test(text)) {
    const key = indicatorIn(text);
    const changes = key ? [ctx.indicatorChange[key]] : Object.values(ctx.indicatorChange);
    if (!changes.some((c) => c !== undefined && c > 0)) {
      issue("error", "UNSUPPORTED_TREND", key ? `Claims improvement in ${key}, but no positive change is on record.` : "Claims improvement, but no positive month-on-month change is on record.");
    }
  }

  // In cited narratives, numbers need citations.
  if (citations && citations.length === 0 && /\d/.test(cleaned)) {
    issue("error", "MISSING_CITATION", "Sentence states figures but cites no facts.");
  }
}

export function validateNarrative(n: Narrative, sheet: FactSheet): ValidationResult {
  const ctx = context(sheet);
  const issues: ClaimIssue[] = [];
  const checked = { sentences: 0, numbers: 0, statusClaims: 0, entities: 0 };
  let idx = 0;
  for (const sec of n.sections) {
    for (const sen of sec.sentences) {
      checked.sentences++;
      checkSentence(sen.text, sen.citations, ctx, idx++, issues, checked);
    }
  }
  return { ok: !issues.some((i) => i.severity === "error"), issues, checked };
}

/** Validate free text with no citations (e.g. the shipped draft): numbers may match any fact. */
export function validateText(text: string, sheet: FactSheet): ValidationResult {
  const ctx = context(sheet);
  const issues: ClaimIssue[] = [];
  const checked = { sentences: 0, numbers: 0, statusClaims: 0, entities: 0 };
  const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  sentences.forEach((s, i) => {
    checked.sentences++;
    checkSentence(s, null, ctx, i, issues, checked);
  });
  return { ok: !issues.some((i) => i.severity === "error"), issues, checked };
}
