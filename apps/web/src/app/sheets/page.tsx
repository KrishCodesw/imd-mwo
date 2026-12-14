import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { RequireAuth } from "@/components/auth/require-auth";
import { DutySheetWorkspace } from "@/components/sheets/duty-sheet-workspace";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Duty sheet",
};

export default function SheetsPage() {
  return (
    <AppShell>
      <RequireAuth>
        <DutySheetWorkspace />
      </RequireAuth>
    </AppShell>
  );
}
