"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search, ShieldCheck, LayoutDashboard, PlusCircle, Radio, ShieldAlert } from "lucide-react";

const NAV_LINKS = [
  { href: "/feed", label: "Live Feed", icon: Radio },
  { href: "/report/lost", label: "Report Lost", icon: Search },
  { href: "/report/found", label: "Report Found", icon: PlusCircle },
  { href: "/dashboard", label: "My Dashboard", icon: LayoutDashboard },
  { href: "/admin", label: "Security Ops", icon: ShieldAlert },
];

export function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5 font-semibold text-slate-900">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <span className="block text-sm font-bold tracking-tight">Lost &amp; Found Detective</span>
            <span className="block text-[11px] font-normal text-slate-500">4-Agent Recovery Engine</span>
          </div>
        </Link>

        <nav className="flex items-center gap-1 overflow-x-auto">
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
