import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { RequireAuth } from "@/components/auth/require-auth";
import { LeaveRequestsWorkspace as LeaveWorkspace } from "@/components/leave/leave-requests-workspace";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Leave calendar",
};

export default function LeavePage() {
  return (
    <AppShell>
      <RequireAuth>
        <LeaveWorkspace />
      </RequireAuth>
    </AppShell>
  );
}
