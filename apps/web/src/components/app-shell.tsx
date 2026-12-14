import Link from "next/link";
import type { ReactNode } from "react";
import { AccountMenu } from "@/components/auth/account-menu";
import { Brand } from "@/components/brand";
import { MainNav } from "@/components/nav/main-nav";

type AppShellProps = {
  children: ReactNode;
};

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="app-frame">
      <header className="app-header">
        <div className="app-header-inner">
          <Brand href="/roster" />
          <MainNav />
          <AccountMenu />
        </div>
      </header>

      <main className="workspace-shell app-main">{children}</main>

      <footer className="workspace-shell app-footer">
        <span>
          MWO Duty Roster System · <Link href="/account">Account</Link>
        </span>
      </footer>
    </div>
  );
}
