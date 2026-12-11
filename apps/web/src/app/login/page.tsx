import type { Metadata } from "next";
import { Brand } from "@/components/brand";
import { LoginForm } from "@/components/login-form";

export const metadata: Metadata = {
  title: "Admin login",
};

export default function LoginPage() {
  return (
    <main className="login-page">
      <section className="login-intro" aria-labelledby="login-heading">
        <Brand href="/login" />

        <div className="login-intro-copy">
          <p className="eyebrow">MWO MUMBAI</p>
          <h1 id="login-heading">Administrative Duty Roster</h1>
        </div>
      </section>

      <section className="login-panel" aria-labelledby="sign-in-heading">
        <div className="login-panel-heading">
          <p className="eyebrow">STAFF ACCESS</p>
          <h2 id="sign-in-heading">Sign in</h2>
        </div>

        <LoginForm />
      </section>
    </main>
  );
}
