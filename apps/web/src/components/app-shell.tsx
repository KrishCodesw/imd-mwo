import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";

type AppShellProps = {
  children: ReactNode;
};

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="app-frame">
      <header className="app-header">
        <div className="app-header-inner">
          <Brand href="/roster" />
          <div className="app-header-actions">
            <Link className="header-link" href="/login">
              Admin login
            </Link>
          </div>
        </div>
      </header>

      <main className="workspace-shell app-main">{children}</main>

      <footer className="workspace-shell app-footer">
        <span>MWO Duty Roster System</span>
      </footer>
    </div>
  );
}
