import { z } from "zod";
import { type DataQualityIssue, type Grade, type SchoolMonthRecord, type Subject } from "@/domain/types";
import { PBL_COLUMNS, type PblColumnKey } from "./columns";
import { readTable } from "./csv";

const count = z.string().regex(/^\d+$/, "must be a non-negative whole number").transform(Number);
const rate = z.string().regex(/^\d+(\.\d+)?$/, "must be a decimal rate").transform(Number);
const yesNo = z.enum(["Yes", "No"]).transform((v) => v === "Yes");

const DECLARED_SUBJECTS: Record<string, Subject[]> = {
  "Math and Science": ["science", "math"],
  Science: ["science"],
  Math: ["math"],
  "Not applicable": [],
};

const declaredClasses = z.string().transform((value, ctx): Grade[] => {
  if (value === "Not conducted") return [];
  if (!/^Class(es)? [678](, [678])*( and [678])?$/.test(value)) {
    ctx.addIssue({ code: "custom", message: `unrecognised class list "${value}"` });
    return z.NEVER;
  }
  return [...new Set((value.match(/[678]/g) ?? []).map(Number))].sort() as Grade[];
});

const declaredSubject = z.string().transform((value, ctx): Subject[] => {
  const subjects = DECLARED_SUBJECTS[value];
  if (!subjects) {
    ctx.addIssue({ code: "custom", message: `unrecognised subject "${value}"` });
    return z.NEVER;
  }
  return subjects;
});

const rowSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "must be YYYY-MM"),
  submittedAt: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/, "must be YYYY-MM-DD HH:MM:SS"),
  schoolName: z.string().min(1),
  schoolCode: z.string().regex(/^SYN-\d+-[A-Z]+$/, "must look like SYN-<n>-<LETTERS>"),
  district: z.string().min(1),
  block: z.string().min(1),
  conducted: yesNo,
  evidenceSubmitted: yesNo,
  declaredClasses,
  declaredSubject,
  enrol6: count,
  sci6: count,
  math6: count,
  enrol7: count,
  sci7: count,
  math7: count,
  enrol8: count,
  sci8: count,
  math8: count,
  providedTotalEnrolment: count,
  providedTotalAttendance: count,
  providedAttendanceRate: rate,
  providedRiskStatus: z.string().min(1),
} satisfies Record<PblColumnKey, z.ZodType>);

export interface PblParseResult {
  records: SchoolMonthRecord[];
  issues: DataQualityIssue[];
}

/** Parse one monthly PBL export. Pure: takes file text, returns normalized records plus issues. */
export function parsePblCsv(text: string, file: string): PblParseResult {
  const table = readTable(text, Object.values(PBL_COLUMNS), file);
  const issues = [...table.issues];
  const records: SchoolMonthRecord[] = [];

  for (const row of table.rows) {
    const line = Number(row.__line);
    const keyed = Object.fromEntries(
      (Object.keys(PBL_COLUMNS) as PblColumnKey[]).map((k) => [k, row[PBL_COLUMNS[k]]]),
    );
    const parsed = rowSchema.safeParse(keyed);
    if (!parsed.success) {
      issues.push({
        code: "ROW_INVALID",
        severity: "error",
        entity: row[PBL_COLUMNS.schoolCode] || `${file}:${line}`,
        month: row[PBL_COLUMNS.month],
        message:
          "Row rejected: " +
          parsed.error.issues.map((i) => `${PBL_COLUMNS[i.path[0] as PblColumnKey] ?? i.path.join(".")}: ${i.message}`).join("; "),
        source: `${file}:${line}`,
      });
      continue;
    }
    const r = parsed.data;
    records.push({
      schoolCode: r.schoolCode,
      schoolName: r.schoolName,
      district: r.district,
      block: r.block,
      month: r.month,
      submittedAt: r.submittedAt,
      conducted: r.conducted,
      evidenceSubmitted: r.evidenceSubmitted,
      declaredGrades: r.declaredClasses,
      declaredSubjects: r.declaredSubject,
      enrolment: { 6: r.enrol6, 7: r.enrol7, 8: r.enrol8 },
      attendance: {
        6: { science: r.sci6, math: r.math6 },
        7: { science: r.sci7, math: r.math7 },
        8: { science: r.sci8, math: r.math8 },
      },
      provided: {
        totalEnrolment: r.providedTotalEnrolment,
        totalAttendance: r.providedTotalAttendance,
        attendanceRate: r.providedAttendanceRate,
        riskStatus: r.providedRiskStatus,
      },
      source: { file, row: line },
    });
  }
  return { records, issues };
}
