import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "ADP Payroll — Time to Payroll",
  description: "Payroll side of the Deltek-to-ADP time-to-payroll integration.",
};

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/employees", label: "Employees" },
  { href: "/timecards", label: "Timecards" },
  { href: "/batches", label: "Payroll Batches" },
  { href: "/imports", label: "Import Log" },
  { href: "/paycodes", label: "Admin Paycodes" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="bg-adp-red text-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3">
            <Link href="/" className="text-xl font-bold tracking-tight">
              ADP Payroll
            </Link>
            <span className="text-sm text-white/80">Workforce Now style time-to-payroll</span>
            <Link href="/login" className="ml-auto rounded bg-white/15 px-3 py-1 text-sm hover:bg-white/25">
              Sign in
            </Link>
          </div>
          <nav className="bg-adp-darkred">
            <div className="mx-auto flex max-w-6xl flex-wrap gap-1 px-4 py-1">
              {NAV.map((item) => (
                <Link key={item.href} href={item.href} className="rounded px-3 py-1.5 text-sm hover:bg-white/15">
                  {item.label}
                </Link>
              ))}
            </div>
          </nav>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
        <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-gray-500">
          Sample data only. Times are 24-hour HH:MM. Hours = (end - start) - meal, rounded to the nearest 0.25.
        </footer>
      </body>
    </html>
  );
}
