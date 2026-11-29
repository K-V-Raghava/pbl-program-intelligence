import { loadDataset, type LoadedDataset } from "@/ingest/dataset";
import type { SchoolMonthRecord } from "@/domain/types";

let cached: LoadedDataset | null = null;

/** The real shipped dataset, parsed once per test file. */
export function dataset(): LoadedDataset {
  cached ??= loadDataset();
  return cached;
}

/** A minimal valid record for hand-built cases. */
export function record(overrides: Partial<SchoolMonthRecord> = {}): SchoolMonthRecord {
  return {
    schoolCode: "SYN-1-AAAA",
    schoolName: "School AAAA",
    district: "District X",
    block: "District X - Block 001",
    month: "2025-09",
    submittedAt: "2025-09-10 10:00:00",
    conducted: true,
    evidenceSubmitted: true,
    declaredGrades: [6, 7, 8],
    declaredSubjects: ["science", "math"],
    enrolment: { 6: 10, 7: 10, 8: 10 },
    attendance: { 6: { science: 8, math: 8 }, 7: { science: 8, math: 8 }, 8: { science: 8, math: 8 } },
    provided: { totalEnrolment: 30, totalAttendance: 48, attendanceRate: 0.8, riskStatus: "On Track" },
    source: { file: "test.csv", row: 2 },
    ...overrides,
  };
}
