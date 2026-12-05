import Link from "next/link";

type BrandProps = {
  href: string;
};

export function Brand({ href }: BrandProps) {
  return (
    <Link className="brand" href={href} aria-label="MWO Duty Roster home">
      <span className="brand-mark">MWO</span>
      <span>
        <strong>Duty Roster</strong>
        <small>Mumbai</small>
      </span>
    </Link>
  );
}
