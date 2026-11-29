import type { Metadata } from "next";
import { Suspense } from "react";
import { ReviewPrep } from "./review-prep";

export const metadata: Metadata = { title: "Review prep · PBL Program Intelligence" };

export default function Page(props: PageProps<"/review">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl animate-pulse space-y-4" aria-busy="true" aria-label="Loading review summary">
          <div className="h-8 w-96 rounded bg-surface-2" />
          <div className="h-20 rounded-xl bg-surface-2" />
          <div className="h-96 rounded-xl bg-surface-2" />
        </div>
      }
    >
      <ReviewPrep searchParams={props.searchParams} />
    </Suspense>
  );
}
