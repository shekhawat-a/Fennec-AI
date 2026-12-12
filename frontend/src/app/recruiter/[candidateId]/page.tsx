import { Suspense } from "react";
import { RoleGuard } from "@/components/auth/RoleGuard";
import { CandidateDossier } from "@/components/recruiter/CandidateDossier";
import { LoadingSkeleton } from "@/components/ui/StateViews";

export default function RecruiterCandidateDossierPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <LoadingSkeleton variant="card" rows={4} />
          <LoadingSkeleton variant="ledger" rows={5} />
        </div>
      }
    >
      <RoleGuard allowedRoles={["recruiter"]}>
        <CandidateDossier />
      </RoleGuard>
    </Suspense>
  );
}
