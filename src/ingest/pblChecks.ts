import { classify } from "@/domain/risk";
import { GRADES, SUBJECTS, type DataQualityIssue, type SchoolMonthRecord } from "@/domain/types";
import { RATE_TOLERANCE } from "@/config/thresholds";

/**
 * Cross-field and cross-month checks on normalized PBL records.
 * Errors block nothing by themselves (rows already passed schema validation) but are surfaced
 * on the data-quality panel; info-level issues document known quirks we deliberately handle.
 */
export function checkPblRecords(records: readonly SchoolMonthRecord[], months: readonly string[]): DataQualityIssue[] {
  const issues: DataQualityIssue[] = [];
  const at = (r: SchoolMonthRecord) => `${r.source.file}:${r.source.row}`;
  const push = (r: SchoolMonthRecord, code: string, severity: DataQualityIssue["severity"], message: string) =>
    issues.push({ code, severity, entity: r.schoolCode, month: r.month, message, source: at(r) });

  for (const r of records) {
    if (!r.submittedAt.startsWith(r.month)) {
      push(r, "TIMESTAMP_OUTSIDE_MONTH", "warning", `Submitted ${r.submittedAt}, outside reporting month ${r.month}.`);
    }
    if (!r.block.startsWith(`${r.district} - `)) {
      push(r, "BLOCK_DISTRICT_MISMATCH", "error", `Block "${r.block}" does not belong to ${r.district}.`);
    }

    let enrolled = 0;
    let attended = 0;
    for (const g of GRADES) {
      enrolled += r.enrolment[g];
      for (const s of SUBJECTS) {
        const a = r.attendance[g][s];
        attended += a;
        if (a > r.enrolment[g]) {
          push(r, "ATTENDANCE_EXCEEDS_ENROLMENT", "error", `Class ${g} ${s} attendance ${a} exceeds enrolment ${r.enrolment[g]}.`);
        }
      }
    }

    // Verify the derived columns shipped in the file rather than trusting them.
    if (enrolled !== r.provided.totalEnrolment) {
      push(r, "DERIVED_ENROLMENT_MISMATCH", "error", `Derived total enrolment ${r.provided.totalEnrolment} ≠ sum of classes ${enrolled}.`);
    }
    if (attended !== r.provided.totalAttendance) {
      push(r, "DERIVED_ATTENDANCE_MISMATCH", "error", `Derived total attendance ${r.provided.totalAttendance} ≠ sum of sessions ${attended}.`);
    }
    const rate = enrolled > 0 ? attended / (2 * enrolled) : 0;
    if (Math.abs(rate - r.provided.attendanceRate) > RATE_TOLERANCE) {
      push(r, "DERIVED_RATE_MISMATCH", "error", `Derived attendance rate ${r.provided.attendanceRate} ≠ recomputed ${rate.toFixed(4)}.`);
    }
    if (classify(r.provided.attendanceRate) !== r.provided.riskStatus) {
      push(r, "DERIVED_RISK_MISMATCH", "warning", `Derived risk "${r.provided.riskStatus}" ≠ band for rate ${r.provided.attendanceRate}.`);
    }

    if (r.evidenceSubmitted && !r.conducted) {
      push(r, "EVIDENCE_WITHOUT_PBL", "error", "Evidence marked submitted although PBL was not conducted.");
    }
    if (!r.conducted && attended > 0) {
      push(r, "ATTENDANCE_WITHOUT_PBL", "error", `PBL not conducted but ${attended} student-sessions reported.`);
    }
    if (r.conducted && attended === 0) {
      push(r, "PBL_WITHOUT_ATTENDANCE", "warning", "PBL conducted but no attendance reported.");
    }
    if (r.conducted && r.declaredGrades.length === 0) {
      push(r, "PBL_WITHOUT_DECLARED_CLASSES", "warning", "PBL conducted but no classes declared.");
    }

    // Respondents often declare a narrower scope than the attendance they report.
    if (r.conducted) {
      const undeclared: string[] = [];
      for (const g of GRADES) {
        for (const s of SUBJECTS) {
          if (r.attendance[g][s] > 0 && !(r.declaredGrades.includes(g) && r.declaredSubjects.includes(s))) {
            undeclared.push(`Class ${g} ${s}`);
          }
        }
      }
      if (undeclared.length) {
        push(
          r,
          "DECLARED_SCOPE_NARROWER",
          "info",
          `Declared "${r.declaredGrades.join(", ") || "none"} / ${r.declaredSubjects.join(", ") || "none"}" but reported attendance for ${undeclared.join(", ")}. Measures use the attendance cells.`,
        );
      }
    }
  }

  // Cross-month: one response per school per month, stable identity and enrolment.
  const bySchool = new Map<string, SchoolMonthRecord[]>();
  for (const r of records) {
    const list = bySchool.get(r.schoolCode) ?? [];
    list.push(r);
    bySchool.set(r.schoolCode, list);
  }
  for (const [code, list] of bySchool) {
    const seen = new Set<string>();
    for (const r of list) {
      if (seen.has(r.month)) push(r, "DUPLICATE_SCHOOL_MONTH", "error", `More than one response for ${code} in ${r.month}.`);
      seen.add(r.month);
    }
    for (const m of months) {
      if (!seen.has(m)) {
        issues.push({ code: "MISSING_SCHOOL_MONTH", severity: "warning", entity: code, month: m, message: `No response from ${code} for ${m}.` });
      }
    }
    const first = list[0];
    for (const r of list.slice(1)) {
      if (r.schoolName !== first.schoolName || r.district !== first.district || r.block !== first.block) {
        push(r, "SCHOOL_ATTRIBUTES_CHANGED", "warning", `Name/district/block differ from ${first.month} (${first.schoolName}, ${first.block}).`);
      }
      if (GRADES.some((g) => r.enrolment[g] !== first.enrolment[g])) {
        push(r, "ENROLMENT_CHANGED", "info", `Class enrolment differs from ${first.month}.`);
      }
    }
  }
  return issues;
}
