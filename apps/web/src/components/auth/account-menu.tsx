"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/lib/auth/provider";

/**
 * Header account area. Shows the signed-in identity and a sign-out action, or
 * a link to the login screen when there is no session.
 */
export function AccountMenu() {
  const { user, status, logout } = useAuth();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  if (status !== "authenticated" || !user) {
    return (
      <div className="app-header-actions">
        <Link className="header-link" href="/login">
          Sign in
        </Link>
      </div>
    );
  }

  const roleLabel = user.role === "ADMIN" ? "Administrator" : "Employee";

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <div className="app-header-actions">
      <span className="account-meta">
        <strong>{user.name ?? user.email}</strong>
        <small>{roleLabel}</small>
      </span>
      <Link className="header-link" href="/account">
        Sessions
      </Link>
      <button
        type="button"
        className="header-button"
        onClick={handleSignOut}
        disabled={signingOut}
      >
        {signingOut ? "Signing out…" : "Sign out"}
      </button>
    </div>
  );
}
