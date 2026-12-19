import type { Metadata } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import { AnalysisSessionProvider } from "@/components/AnalysisSessionContext";
import "./globals.css";

const geist = localFont({
  src: "./fonts/GeistVF.woff",
  weight: "100 900",
  display: "swap",
  variable: "--font-geist",
});

export const metadata: Metadata = {
  title: "Resumate",
  description:
    "Analyze a résumé document or scan and get evidence-backed feedback on parseability, resume quality, and job match.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geist.variable} flex min-h-screen flex-col font-sans antialiased`}>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        <header className="border-b border-line bg-white">
          <div className="page-frame flex h-[4.5rem] items-center">
            <Link href="/" className="inline-flex items-center gap-3 rounded-lg text-[1.2rem] font-semibold tracking-[-0.045em] text-ink">
              <span aria-hidden="true" className="brand-mark"><span /></span>
              Resumate
            </Link>
          </div>
        </header>

        <AnalysisSessionProvider>
          <main id="main-content" className="page-frame flex-1">
            {children}
          </main>
        </AnalysisSessionProvider>

        <footer className="border-t border-line text-sm text-muted">
          <div className="page-frame flex flex-col gap-1.5 py-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-medium text-ink">Resumate</p>
            <p>Résumé text stays in this tab during your review.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
