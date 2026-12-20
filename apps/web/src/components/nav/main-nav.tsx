"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/provider";
import {
  canAccessCoverLedger,
  canAccessDutySheets,
  canAccessPersonalLeave,
} from "@/lib/auth/access";
import type { AuthUser } from "@/lib/auth/types";

type NavItem = {
  href: string;
  label: string;
};

/** Links every signed-in account can reach. */
export const BASE_NAV_ITEMS: NavItem[] = [
  { href: "/roster", label: "Duty roster" },
  { href: "/leave", label: "Leave calendar" },
];

const MY_LEAVE_ITEM: NavItem = {
  href: "/leave/requests",
  label: "My leave",
};

/** Administrative screens: duty sheets, generation and the audit history. */
const DUTY_SHEETS_ITEM: NavItem = {
  href: "/sheets",
  label: "Duty sheets",
};

/** Administrative screen: cover, swap and cancellation ledger. */
const COVER_LEDGER_ITEM: NavItem = {
  href: "/ledger",
  label: "Cover & swap",
};

/**
 * Employee navigation always includes personal leave. Administrators only see
 * it when the account is linked to a staff record and may request leave; their
 * approvals happen from the leave calendar instead.
 *
 * Duty sheets are administrative, so only an administrator sees that link.
 */
export function getMainNavItems(
  user: AuthUser | null,
  canWriteLeave: boolean,
): NavItem[] {
  const items = [...BASE_NAV_ITEMS];
  if (canAccessDutySheets(user)) items.push(DUTY_SHEETS_ITEM);
  if (canAccessCoverLedger(user)) items.push(COVER_LEDGER_ITEM);
  if (canAccessPersonalLeave(user, canWriteLeave)) items.push(MY_LEAVE_ITEM);
  return items;
}

function isActiveRoute(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  if (href === "/roster") return pathname === "/roster" || pathname.startsWith("/roster/");
  if (href === "/leave") return pathname === "/leave";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Primary navigation between the roster and leave screens. */
export function MainNav() {
  const pathname = usePathname();
  const { user, canWriteLeave } = useAuth();
  const items = getMainNavItems(user, canWriteLeave);

  return (
    <nav className="app-nav" aria-label="Primary">
      <ul className="app-nav-list">
        {items.map((item) => {
          const active = isActiveRoute(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                className={
                  active
                    ? "app-nav-link app-nav-link--active"
                    : "app-nav-link"
                }
                href={item.href}
                aria-current={active ? "page" : undefined}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
