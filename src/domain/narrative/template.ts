import { monthLabel } from "../filters";
import type { IndicatorKey } from "../assess";
import type { Fact, FactSheet } from "../factsheet";
import type { Narrative, NarrativeSection, NarrativeSentence } from "./types";

const RATE_FACT: Record<IndicatorKey, string> = { participation: "PART_RATE", evidence: "EVID_RATE", attendance: "ATT_RATE" };
const CHANGE_FACT: Record<IndicatorKey, string> = { participation: "PART_CHANGE", evidence: "EVID_CHANGE", attendance: "ATT_CHANGE" };
const NAME: Record<IndicatorKey, string> = { participation: "PBL participation", evidence: "evidence submission", attendance: "attendance" };

function listJoin(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/**
 * Deterministic report writer. Every number it prints is a fact's own `display` string, so the
 * claim checker passes by construction; this is the guaranteed fallback when AI is off or fails.
 */
export function templateNarrative(sheet: FactSheet): Narrative {
  const F = sheet.facts;
  const d = (id: string) => F[id].display;
  const has = (id: string) => id in F && F[id].value !== null;
  const s = (text: string, citations: string[], kind: NarrativeSentence["kind"] = "fact"): NarrativeSentence => ({ text, citations, kind });
  const change = (f: Fact) => {
    const v = f.value as number;
    const abs = f.display.replace(/^[+−-]/, "");
    if (Math.abs(v) < 0.0005) return "held steady";
    return v > 0 ? `rose ${abs}` : `fell ${abs}`;
  };

  const sections: NarrativeSection[] = [];

  // 1. Progress
  const progress: NarrativeSentence[] = [
    s(`In ${sheet.monthLabel}, ${sheet.grant.grantName} covered ${d("SCHOOLS")} schools across ${listJoin(sheet.grant.coveredDistricts)}.`, ["SCHOOLS"]),
    s(
      `${d("PART_RATE")} of schools ran PBL (${d("PART_SCHOOLS")} schools), ${d("EVID_RATE")} submitted evidence, and attendance reached ${d("ATT_RATE")} of possible student-sessions.`,
      ["PART_RATE", "PART_SCHOOLS", "EVID_RATE", "ATT_RATE"],
    ),
  ];
  if (has("PART_CHANGE") && has("EVID_CHANGE") && has("ATT_CHANGE") && sheet.prevMonth) {
    progress.push(
      s(
        `Compared with ${monthLabel(sheet.prevMonth)}, PBL participation ${change(F.PART_CHANGE)}, evidence submission ${change(F.EVID_CHANGE)} and attendance ${change(F.ATT_CHANGE)}.`,
        ["PART_CHANGE", "EVID_CHANGE", "ATT_CHANGE"],
      ),
    );
  } else {
    progress.push(s(`This is the first reporting month, so no month-on-month change is reported.`, []));
  }
  if (has("ATT_PART_RATE")) {
    progress.push(s(`In schools that ran PBL, attendance was ${d("ATT_PART_RATE")} of possible student-sessions.`, ["ATT_PART_RATE"]));
  }
  sections.push({ heading: "Progress this month", sentences: progress });

  // 2. Risks and gaps
  const risks: NarrativeSentence[] = [];
  const a = sheet.assessment;
  const weakest = a.indicators.find((i) => i.key === a.weakest);
  if (weakest) {
    risks.push(
      s(
        `Overall status is ${d("STATUS")}, set by the weakest indicator, ${NAME[weakest.key]} (${d(RATE_FACT[weakest.key])}).`,
        ["STATUS", "WEAKEST", RATE_FACT[weakest.key]],
      ),
    );
  }
  const below = a.indicators.filter((i) => i.value !== null && i.band !== "On Track");
  if (below.length) {
    risks.push(
      s(
        `Below the ${d("THRESHOLD_ON_TRACK")} target: ${listJoin(below.map((i) => `${NAME[i.key]} (${d(RATE_FACT[i.key])})`))}.`,
        ["THRESHOLD_ON_TRACK", ...below.map((i) => RATE_FACT[i.key])],
      ),
    );
  } else {
    risks.push(s(`All three indicators are at or above the ${d("THRESHOLD_ON_TRACK")} target.`, ["THRESHOLD_ON_TRACK", "PART_RATE", "EVID_RATE", "ATT_RATE"]));
  }
  if (sheet.byDistrict.length > 1) {
    const [low, ...rest] = sheet.byDistrict;
    const others = rest.map((r) => r.factId);
    const range = rest.map((r) => r.kpis.attendanceRate ?? 0);
    const minId = others[range.indexOf(Math.min(...range))];
    const maxId = others[range.indexOf(Math.max(...range))];
    risks.push(
      s(
        `${low.district} has the lowest attendance among covered districts at ${d(low.factId)}, against ${d(minId)} to ${d(maxId)} in the others.`,
        [low.factId, minId, maxId],
      ),
    );
  }
  sections.push({ heading: "Risks and gaps", sentences: risks });

  // 3. Finance
  if (sheet.finance) {
    const fin: NarrativeSentence[] = [
      s(
        `By the end of ${sheet.monthLabel}, ${d("FIN_UTILISED")} of ${d("FIN_APPROVED")} approved had been utilised (${d("FIN_RATE")}), with ${d("FIN_EXPECTED")} of the grant period elapsed.`,
        ["FIN_UTILISED", "FIN_APPROVED", "FIN_RATE", "FIN_EXPECTED"],
      ),
      s(`Spending this month was ${d("FIN_MONTH")}.`, ["FIN_MONTH"]),
    ];
    if (sheet.finance.isFinalMonth) {
      fin.push(s(`The grant period ends this month with ${d("FIN_UNSPENT")} unspent.`, ["FIN_UNSPENT"]));
    } else if (sheet.finance.underspendAlert) {
      fin.push(s(`Utilisation trails a linear spending plan by ${d("FIN_VARIANCE").replace(/^[+−-]/, "")}.`, ["FIN_VARIANCE"]));
    }
    sections.push({ heading: "Finance", sentences: fin });
  }

  // 4. Milestones and reporting
  const ms: NarrativeSentence[] = sheet.milestones.map((m, i) => s(`${m.name}: ${m.status} (owner: ${m.ownerRole}).`, [`MILESTONE_${i + 1}`]));
  if (has("REPORT_DUE")) ms.push(s(`This report is due on ${d("REPORT_DUE")}; its recorded status is “${d("REPORT_STATUS")}”.`, ["REPORT_DUE", "REPORT_STATUS"]));
  if (ms.length) sections.push({ heading: "Milestones and reporting", sentences: ms });

  // 5. Evidence
  if (sheet.evidence.length) {
    const items = sheet.evidence.map(
      (e) =>
        `${e.asset.recordId} (${e.asset.recordType.replace(/_/g, " ")} “${e.asset.title}”, ${e.scope === "grant-wide" ? "grant-wide" : e.asset.district}, ${monthLabel(e.asset.month, "short")})`,
    );
    sections.push({
      heading: "Evidence",
      sentences: [
        s(`${d("EVIDENCE_COUNT")} synthetic evidence assets are linked to this report: ${listJoin(items)}.`, ["EVIDENCE_COUNT", ...sheet.evidence.map((e) => e.asset.recordId)]),
      ],
    });
  } else {
    sections.push({
      heading: "Evidence",
      sentences: [s(`No evidence assets are linked for ${sheet.monthLabel}.`, ["EVIDENCE_COUNT"])],
    });
  }

  // 6. Focus (interpretation, marked as such)
  const focus: NarrativeSentence[] = [];
  if (weakest && weakest.band !== "On Track") {
    const low = sheet.byDistrict[0];
    const where = weakest.key === "attendance" && low ? `, starting with ${low.district} (${d(low.factId)})` : "";
    focus.push(
      s(
        `Next month's follow-up should concentrate on ${NAME[weakest.key]}${where}, since it is the indicator holding the grant at ${d("STATUS")}.`,
        ["STATUS", RATE_FACT[weakest.key], ...(where ? [low.factId] : [])],
        "explanation",
      ),
    );
  }
  for (const i of a.indicators) {
    if (i.key === a.weakest || i.band === "On Track" || !has(CHANGE_FACT[i.key])) continue;
    focus.push(
      s(`${NAME[i.key][0].toUpperCase()}${NAME[i.key].slice(1)} is also below target at ${d(RATE_FACT[i.key])} and needs continued attention.`, [RATE_FACT[i.key]], "explanation"),
    );
  }
  if (sheet.finance?.isFinalMonth && sheet.finance.totals.unspent > 0) {
    focus.push(s(`The final report should explain the ${d("FIN_UNSPENT")} unspent at period end.`, ["FIN_UNSPENT"], "explanation"));
  }
  if (focus.length) sections.push({ heading: "Focus for next month", sentences: focus });

  return { provider: "template", sections };
}

/** Plain-text export with a sources appendix, for pasting into a donor report. */
export function narrativeToMarkdown(n: Narrative, sheet: FactSheet): string {
  const lines: string[] = [`## ${sheet.grant.grantName} — ${sheet.monthLabel}`, ""];
  const cited = new Set<string>();
  for (const sec of n.sections) {
    lines.push(`### ${sec.heading}`, "");
    for (const sen of sec.sentences) {
      sen.citations.forEach((c) => cited.add(c));
      lines.push(`- ${sen.kind === "explanation" ? "_(Interpretation)_ " : ""}${sen.text}`);
    }
    lines.push("");
  }
  lines.push("### Sources", "");
  for (const id of cited) {
    const f = sheet.facts[id];
    const e = sheet.evidence.find((x) => x.asset.recordId === id);
    if (f) lines.push(`- ${f.label}: ${f.display} — ${f.source}`);
    else if (e) lines.push(`- ${id}: ${e.asset.title} (${e.asset.relativePath}) — ${e.asset.usageNote}`);
  }
  lines.push("", "_All figures are synthetic and for assessment use only._");
  return lines.join("\n");
}
