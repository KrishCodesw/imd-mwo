import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { RequireAuth } from "@/components/auth/require-auth";
import { CoverLedgerWorkspace } from "@/components/ledger/cover-ledger-workspace";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cover & swap",
};

export default function LedgerPage() {
  return (
    <AppShell>
      <RequireAuth>
        <CoverLedgerWorkspace />
      </RequireAuth>
    </AppShell>
  );
}
