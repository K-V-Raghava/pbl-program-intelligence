/**
 * npm run smoke -- [baseUrl]
 *
 * Requests every page (with representative filters) from a running server and fails if any page
 * errors or is missing the text that proves it rendered real data. Default base: http://localhost:3000.
 */
const base = (process.argv[2] ?? process.env.SMOKE_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

const pages: { path: string; expect: string[] }[] = [
  { path: "/", expect: ["September 2025", "2,300"] },
  { path: "/?district=District+S", expect: ["District S", "Block 007"] },
  { path: "/?block=District+S+-+Block+007", expect: ["School"] },
  { path: "/?month=2025-07&grade=7&subject=math", expect: ["July 2025"] },
  { path: "/review", expect: ["September 2025"] },
  { path: "/review?month=2025-08&district=District+S", expect: ["Needs revision"] },
  { path: "/grants", expect: ["Learning Support Grant AA"] },
  { path: "/grants?grant=GRANT_BB_2025&month=2025-09", expect: ["STATUS_CONTRADICTION"] },
  { path: "/grants?grant=GRANT_CC_2025&month=2025-07", expect: ["No evidence assets are linked"] },
  { path: "/actions", expect: ["Visit District M - Block 009"] },
  { path: "/data-quality", expect: ["GRANT_PERFORMANCE_RECONCILED"] },
];

const BAD = ["Application error", "Unhandled Runtime Error", "Internal Server Error"];

async function main() {
  let failed = 0;
  for (const p of pages) {
    const started = Date.now();
    try {
      const res = await fetch(base + p.path, { signal: AbortSignal.timeout(120_000) });
      const html = await res.text();
      const problems = [
        ...(res.ok ? [] : [`HTTP ${res.status}`]),
        ...BAD.filter((b) => html.includes(b)).map((b) => `contains "${b}"`),
        ...p.expect.filter((e) => !html.includes(e)).map((e) => `missing "${e}"`),
      ];
      if (problems.length) failed++;
      console.log(`${problems.length ? "✗" : "✓"} ${p.path} (${Date.now() - started} ms)${problems.length ? ` - ${problems.join(", ")}` : ""}`);
    } catch (err) {
      failed++;
      console.log(`✗ ${p.path} - ${(err as Error).message}`);
    }
  }
  console.log(failed ? `\n${failed} of ${pages.length} pages failed` : `\nAll ${pages.length} pages OK`);
  process.exit(failed ? 1 : 0);
}

main();
