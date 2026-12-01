import Link from "next/link";

const modules = [
  {
    title: "Duty roster",
    description: "View the planned duties and approved changes.",
    status: "Frontend work pending",
  },
  {
    title: "Leave and attendance",
    description: "Review leave records and daily attendance.",
    status: "Frontend work pending",
  },
  {
    title: "Cover suggestions",
    description: "Review cover options before admin approval.",
    status: "Solver integration pending",
  },
];

export default function HomePage() {
  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="MWO Duty Roster home">
          <span className="brand-mark">MWO</span>
          <span>
            <strong>Duty Roster</strong>
            <small>Mumbai</small>
          </span>
        </Link>
        <span className="environment-label">Project scaffold</span>
      </header>

      <section className="intro">
        <p className="eyebrow">MWO MUMBAI</p>
        <h1>Duty management</h1>
        <p className="intro-copy">
          A single place to review duty arrangements, leave and cover changes.
          Every proposed change remains subject to admin approval.
        </p>
      </section>

      <section className="module-grid" aria-label="Application modules">
        {modules.map((module) => (
          <article className="module-card" key={module.title}>
            <div className="module-card-top">
              <span className="module-indicator" aria-hidden="true" />
              <span className="module-status">{module.status}</span>
            </div>
            <h2>{module.title}</h2>
            <p>{module.description}</p>
          </article>
        ))}
      </section>

      <footer className="page-footer">
        <span>MWO Duty Roster System</span>
        <span>Initial frontend scaffold</span>
      </footer>
    </main>
  );
}
