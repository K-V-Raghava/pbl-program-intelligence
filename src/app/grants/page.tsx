import type { Metadata } from "next";
import { Suspense } from "react";
import { GrantReport } from "./grant-report";

export const metadata: Metadata = { title: "Grant report · PBL Program Intelligence" };

export default function Page(props: PageProps<"/grants">) {
  return (
    <Suspense
      fallback={
        <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading grant report">
          <div className="h-8 w-80 rounded bg-surface-2" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="h-28 rounded-xl bg-surface-2" />
            ))}
          </div>
          <div className="h-96 rounded-xl bg-surface-2" />
        </div>
      }
    >
      <GrantReport searchParams={props.searchParams} />
    </Suspense>
  );
}
