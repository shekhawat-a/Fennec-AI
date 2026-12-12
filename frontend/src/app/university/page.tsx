import { Suspense } from "react";
import { RoleGuard } from "@/components/auth/RoleGuard";
import { UniversityWorkspace } from "@/components/university/UniversityWorkspace";
import { LoadingSkeleton } from "@/components/ui/StateViews";

export default function UniversityPage() {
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
      <RoleGuard allowedRoles={["university"]}>
        <UniversityWorkspace />
      </RoleGuard>
    </Suspense>
  );
}
