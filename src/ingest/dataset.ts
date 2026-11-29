import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Dataset, Month } from "@/domain/types";
import { checkGrantData } from "./grantChecks";
import { parseEvidenceCsv, parseFinanceCsv, parsePerformanceCsv } from "./grants";
import { parsePblCsv } from "./pbl";
import { checkPblRecords } from "./pblChecks";

export interface DatasetPaths {
  pblDir: string;
  financeCsv: string;
  performanceCsv: string;
  evidenceCsv: string;
  /** Folder that evidence `relative_path` values resolve against. */
  evidenceRoot: string;
}

export function defaultPaths(root = process.cwd()): DatasetPaths {
  return {
    pblDir: path.join(root, "data/raw/pbl"),
    financeCsv: path.join(root, "data/raw/grants/01_Grant_Profile_and_Finance.csv"),
    performanceCsv: path.join(root, "data/raw/grants/02_Grant_Performance_and_Report_Material.csv"),
    evidenceCsv: path.join(root, "data/raw/grants/03_Evidence_and_Media_Index.csv"),
    evidenceRoot: path.join(root, "public/evidence"),
  };
}

export interface LoadedDataset extends Dataset {
  files: { file: string; sha256: string }[];
}

/** Read, validate, normalize and cross-check every source file. No database involved. */
export function loadDataset(paths: DatasetPaths = defaultPaths()): LoadedDataset {
  const files: LoadedDataset["files"] = [];
  const read = (p: string) => {
    const text = readFileSync(p, "utf8");
    files.push({ file: path.basename(p), sha256: createHash("sha256").update(text).digest("hex") });
    return text;
  };

  const pblFiles = readdirSync(paths.pblDir).filter((f) => f.toLowerCase().endsWith(".csv")).sort();
  const parsed = pblFiles.map((f) => parsePblCsv(read(path.join(paths.pblDir, f)), f));
  const records = parsed.flatMap((p) => p.records);
  const months: Month[] = [...new Set(records.map((r) => r.month))].sort();

  const fin = parseFinanceCsv(read(paths.financeCsv), path.basename(paths.financeCsv));
  const perf = parsePerformanceCsv(read(paths.performanceCsv), path.basename(paths.performanceCsv));
  const ev = parseEvidenceCsv(read(paths.evidenceCsv), path.basename(paths.evidenceCsv));

  const issues = [
    ...parsed.flatMap((p) => p.issues),
    ...fin.issues,
    ...perf.issues,
    ...ev.issues,
    ...checkPblRecords(records, months),
    ...checkGrantData({
      records,
      months,
      grants: fin.grants,
      finance: fin.finance,
      reports: perf.reports,
      evidence: ev.evidence,
      fileExists: (rel) => existsSync(path.join(paths.evidenceRoot, rel)),
    }),
  ];

  return {
    records,
    months,
    grants: fin.grants,
    finance: fin.finance,
    grantReports: perf.reports,
    evidence: ev.evidence,
    issues,
    files,
  };
}
