import { Suspense } from "react";
import { RoleGuard } from "@/components/auth/RoleGuard";
import { RecruiterWorkspace } from "@/components/recruiter/RecruiterWorkspace";
import { LoadingSkeleton } from "@/components/ui/StateViews";

export default function RecruiterPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <LoadingSkeleton variant="card" rows={2} />
          <LoadingSkeleton variant="ledger" rows={2} />
          <LoadingSkeleton variant="table" rows={5} />
        </div>
      }
    >
      <RoleGuard allowedRoles={["recruiter"]}>
        <RecruiterWorkspace />
      </RoleGuard>
    </Suspense>
  );
}
