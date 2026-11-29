"use client";

import { CopyButton } from "./CopyButton";

const button = "h-8 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-2";

/** Copy, download and print controls. Hidden when printing. */
export function ExportBar({ markdown, csv, csvName }: { markdown: string; csv: string; csvName: string }) {
  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      <CopyButton text={markdown} label="Copy summary as Markdown" />
      <button
        type="button"
        className={button}
        onClick={() => {
          const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
          const a = document.createElement("a");
          a.href = url;
          a.download = csvName;
          a.click();
          URL.revokeObjectURL(url);
        }}
      >
        Download school lists (CSV)
      </button>
      <button type="button" className={button} onClick={() => window.print()}>
        Print or save as PDF
      </button>
    </div>
  );
}
