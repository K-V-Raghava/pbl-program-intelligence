import { Suspense } from "react";
import { ProgramReview } from "./program-review";

export default function Page(props: PageProps<"/">) {
  return (
    <Suspense fallback={<ReviewSkeleton />}>
      <ProgramReview searchParams={props.searchParams} />
    </Suspense>
  );
}

function ReviewSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading program review">
      <div className="h-8 w-72 rounded bg-surface-2" />
      <div className="h-14 rounded-xl bg-surface-2" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-32 rounded-xl bg-surface-2" />
        ))}
      </div>
      <div className="h-72 rounded-xl bg-surface-2" />
    </div>
  );
}
