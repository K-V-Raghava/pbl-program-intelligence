import { parse } from "csv-parse/sync";
import type { DataQualityIssue } from "@/domain/types";

export interface Table {
  rows: Record<string, string>[];
  issues: DataQualityIssue[];
  /** False when the header does not match; rows are then empty and the file is rejected. */
  ok: boolean;
}

/**
 * Parse a CSV and require its header to match `expected` exactly (same names, same order).
 * A header mismatch is an error for the whole file: loading a reworded survey into the wrong
 * columns is worse than loading nothing.
 */
export function readTable(text: string, expected: readonly string[], file: string): Table {
  const issues: DataQualityIssue[] = [];
  let raw: string[][];
  try {
    raw = parse(text, { bom: true, skip_empty_lines: true, relax_column_count: true }) as string[][];
  } catch (err) {
    issues.push({
      code: "CSV_UNPARSEABLE",
      severity: "error",
      entity: file,
      message: `Could not parse CSV: ${(err as Error).message}`,
      source: file,
    });
    return { rows: [], issues, ok: false };
  }

  const [header, ...body] = raw;
  const missing = expected.filter((h) => !header?.includes(h));
  const unexpected = (header ?? []).filter((h) => !expected.includes(h));
  if (!header || missing.length || unexpected.length || header.length !== expected.length) {
    issues.push({
      code: "HEADER_MISMATCH",
      severity: "error",
      entity: file,
      message:
        `Header does not match the expected layout. ` +
        (missing.length ? `Missing: ${missing.map((m) => JSON.stringify(m)).join(", ")}. ` : "") +
        (unexpected.length ? `Unexpected: ${unexpected.map((m) => JSON.stringify(m)).join(", ")}.` : ""),
      source: file,
    });
    return { rows: [], issues, ok: false };
  }

  const rows: Record<string, string>[] = [];
  body.forEach((cells, i) => {
    const line = i + 2; // 1-based, after the header
    if (cells.length !== header.length) {
      issues.push({
        code: "ROW_COLUMN_COUNT",
        severity: "error",
        entity: `${file}:${line}`,
        message: `Row has ${cells.length} cells, expected ${header.length}; row skipped.`,
        source: `${file}:${line}`,
      });
      return;
    }
    const row: Record<string, string> = { __line: String(line) };
    header.forEach((h, j) => {
      row[h] = cells[j].trim();
    });
    rows.push(row);
  });
  return { rows, issues, ok: true };
}
