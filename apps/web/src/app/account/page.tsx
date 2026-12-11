import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { SessionsPanel } from "@/components/account/sessions-panel";
import { RequireAuth } from "@/components/auth/require-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Account",
};

export default function AccountPage() {
  return (
    <AppShell>
      <RequireAuth>
        <SessionsPanel />
      </RequireAuth>
    </AppShell>
  );
}
