"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useAuth } from "@/lib/auth/provider";
import { canAccessPersonalLeave } from "@/lib/auth/access";

/**
 * Route-level guard for `/leave/requests`. The navigation hides personal leave
 * from unlinked administrators, but the route itself must enforce the same
 * rule so a direct URL cannot bypass it.
 */
export function RequirePersonalLeave({ children }: { children: ReactNode }) {
  const { user, canWriteLeave } = useAuth();

  if (canAccessPersonalLeave(user, canWriteLeave)) {
    return <>{children}</>;
  }

  return (
    <section
      className="workspace-section"
      aria-labelledby="personal-leave-denied-heading"
    >
      <div className="section-heading">
        <div>
          <p className="section-eyebrow">My leave</p>
          <h2 id="personal-leave-denied-heading">
            My leave is not available for this account
          </h2>
        </div>
      </div>
      <div className="section-body">
        <p className="loading-message">
          Personal leave requires a linked staff record and the leave
          self-service permission. Administrators review and approve leave from
          the Leave calendar.
        </p>
        <p>
          <Link className="header-link" href="/leave">
            Go to Leave calendar
          </Link>
        </p>
      </div>
    </section>
  );
}
