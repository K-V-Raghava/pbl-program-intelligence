"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Program review" },
  { href: "/review", label: "Review prep" },
  { href: "/grants", label: "Grant report" },
  { href: "/actions", label: "Actions" },
  { href: "/data-quality", label: "Data quality" },
] as const;

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav className="-mr-2 flex min-w-0 gap-1 overflow-x-auto text-sm whitespace-nowrap">
      {LINKS.map((l) => {
        const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 font-medium hover:bg-surface-2 ${active ? "bg-surface-2 text-ink" : "text-ink-2"}`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
