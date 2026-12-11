import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { RequireAuth } from "@/components/auth/require-auth";
import { RosterWorkspace } from "@/components/roster/roster-workspace";
import { getTodayIso } from "@/lib/roster/calendar";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Duty roster",
};

export default function RosterPage() {
  return (
    <AppShell>
      <RequireAuth>
        <RosterWorkspace initialDate={getTodayIso()} />
      </RequireAuth>
    </AppShell>
  );
}
