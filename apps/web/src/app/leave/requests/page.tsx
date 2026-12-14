import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { RequireAuth } from "@/components/auth/require-auth";
import { RequirePersonalLeave } from "@/components/auth/require-personal-leave";
import { LeaveRequestsWorkspace } from "@/components/leave/leave-requests-workspace";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My leave",
};

export default function LeaveRequestsPage() {
  return (
    <AppShell>
      <RequireAuth>
        <RequirePersonalLeave>
          <LeaveRequestsWorkspace />
        </RequirePersonalLeave>
      </RequireAuth>
    </AppShell>
  );
}
