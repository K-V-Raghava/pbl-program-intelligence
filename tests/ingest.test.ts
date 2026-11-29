import { describe, expect, it } from "vitest";
import { PBL_COLUMNS } from "@/ingest/columns";
import { parseEvidenceCsv, parseMilestones } from "@/ingest/grants";
import { parsePblCsv } from "@/ingest/pbl";
import { checkPblRecords } from "@/ingest/pblChecks";
import { dataset, record } from "./fixtures";

const header = Object.values(PBL_COLUMNS).map((h) => `"${h}"`).join(",");
const goodRow =
  '2025-09,2025-09-08 09:17:00,School AAKD,SYN-264-AAKD,District A,District A - Block 001,Yes,Yes,"Classes 6, 7 and 8",Math and Science,27,20,21,35,26,26,32,24,30,94,147,0.7819,On Track';

describe("shipped dataset", () => {
  it("loads every row with no errors", () => {
    const d = dataset();
    expect(d.records).toHaveLength(6900);
    expect(d.months).toEqual(["2025-07", "2025-08", "2025-09"]);
    expect(d.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(d.issues.filter((i) => i.code === "GRANT_PERFORMANCE_RECONCILED")).toHaveLength(9);
  });

  it("records the declared-vs-reported scope mismatch as info", () => {
    const n = dataset().issues.filter((i) => i.code === "DECLARED_SCOPE_NARROWER").length;
    expect(n).toBe(765 + 856 + 939);
  });
});

describe("parsePblCsv", () => {
  it("parses a valid row into cell-grain measures", () => {
    const { records, issues } = parsePblCsv(`${header}\n${goodRow}\n`, "t.csv");
    expect(issues).toEqual([]);
    expect(records[0].attendance[8]).toEqual({ science: 24, math: 30 });
    expect(records[0].declaredGrades).toEqual([6, 7, 8]);
  });

  it("rejects the whole file when a survey question is reworded", () => {
    const reworded = header.replace("Which subject do you teach?", "Which subjects do you teach?");
    const { records, issues } = parsePblCsv(`${reworded}\n${goodRow}\n`, "t.csv");
    expect(records).toEqual([]);
    expect(issues[0].code).toBe("HEADER_MISMATCH");
  });

  it("rejects a row with a non-numeric count and keeps the rest", () => {
    const bad = goodRow.replace(",27,20,", ",twenty,20,").replace("SYN-264-AAKD", "SYN-265-AAKE");
    const { records, issues } = parsePblCsv(`${header}\n${goodRow}\n${bad}\n`, "t.csv");
    expect(records).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: "ROW_INVALID", entity: "SYN-265-AAKE", source: "t.csv:3" });
  });
});

describe("cross-field checks", () => {
  const codes = (r: ReturnType<typeof record>) => checkPblRecords([r], [r.month]).map((i) => i.code);

  it("flags evidence without PBL and attendance without PBL", () => {
    expect(codes(record({ conducted: false }))).toEqual(expect.arrayContaining(["EVIDENCE_WITHOUT_PBL", "ATTENDANCE_WITHOUT_PBL"]));
  });

  it("flags attendance above enrolment", () => {
    const r = record({ attendance: { 6: { science: 11, math: 8 }, 7: { science: 8, math: 8 }, 8: { science: 8, math: 8 } } });
    expect(codes(r)).toContain("ATTENDANCE_EXCEEDS_ENROLMENT");
  });

  it("verifies the shipped derived columns", () => {
    expect(codes(record({ provided: { totalEnrolment: 31, totalAttendance: 48, attendanceRate: 0.8, riskStatus: "On Track" } }))).toContain(
      "DERIVED_ENROLMENT_MISMATCH",
    );
  });

  it("flags a block that does not belong to its district", () => {
    expect(codes(record({ block: "District Y - Block 001" }))).toContain("BLOCK_DISTRICT_MISMATCH");
  });
});

describe("grant file parsing", () => {
  it("parses milestones into name, status and owner role", () => {
    const { milestones, unparsed } = parseMilestones(
      "Monthly review completed: Completed (Program Manager) | Evidence pack prepared: At Risk (M&E Lead)",
    );
    expect(unparsed).toEqual([]);
    expect(milestones[1]).toEqual({ name: "Evidence pack prepared", status: "At Risk", ownerRole: "M&E Lead" });
  });

  it("refuses evidence paths that leave the evidence folder", () => {
    const csv =
      "record_id,record_type,grant_id,donor,reporting_month,district,title,summary_or_caption,file_name,relative_path,usage_note\n" +
      "X1,image,GRANT_AA_2025,Donor AA,2025-09,District T,t,c,f.png,../../etc/f.png,n\n";
    const { evidence, issues } = parseEvidenceCsv(csv, "e.csv");
    expect(evidence).toEqual([]);
    expect(issues[0].code).toBe("ROW_INVALID");
  });
});
