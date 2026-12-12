import { Suspense } from "react";
import { RoleGuard } from "@/components/auth/RoleGuard";
import { InterviewWorkspace } from "@/components/interview/InterviewWorkspace";
import { LoadingSkeleton } from "@/components/ui/StateViews";

export default function InterviewPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <LoadingSkeleton variant="card" rows={2} />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <LoadingSkeleton variant="card" rows={5} />
            <LoadingSkeleton variant="card" rows={4} />
          </div>
        </div>
      }
    >
      <RoleGuard allowedRoles={["student"]}>
        <InterviewWorkspace />
      </RoleGuard>
    </Suspense>
  );
}
