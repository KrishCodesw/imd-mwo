"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/provider";

/**
 * Renders authenticated content only. While the refresh cookie is being
 * checked it shows a neutral loading panel; once the session is known to be
 * missing it redirects to the login screen.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "anonymous") {
      router.replace("/login");
    }
  }, [status, router]);

  if (status === "authenticated") {
    return <>{children}</>;
  }

  const heading =
    status === "loading" ? "Checking your session" : "Redirecting to sign in";

  return (
    <section className="workspace-section" aria-live="polite">
      <div className="section-heading">
        <div>
          <p className="section-eyebrow">Account</p>
          <h2>{heading}</h2>
        </div>
      </div>
      <div className="section-body">
        <p className="loading-message">
          {status === "loading"
            ? "Restoring your session…"
            : "You need to sign in to view the duty roster."}
        </p>
      </div>
    </section>
  );
}
