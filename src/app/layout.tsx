import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import Watermark from "@/components/general/Watermark";
import Providers from "@/components/general/Providers";
import { BackendAvailabilityProvider } from "@/context/backend-availability-context";
import { BackendStatusBanner } from "@/components/general/BackendStatusBanner";

// UI text: Public Sans, a plain and very legible grotesque drawn for public services.
// Fonts are bundled from src/app/fonts (SIL OFL) so builds never depend on
// reaching Google Fonts; CI builds failed intermittently on that download.
const publicSans = localFont({
  src: "./fonts/public-sans-latin-wght.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-public-sans",
});

// Page titles: Source Serif 4, a calm letterhead serif.
const sourceSerif = localFont({
  src: "./fonts/source-serif-4-latin-wght.woff2",
  weight: "200 900",
  display: "swap",
  variable: "--font-source-serif",
});

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f9f7f1" },
    { media: "(prefers-color-scheme: dark)", color: "#141b19" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL("https://quick-clinic-nine.vercel.app"),
  title: "Quick Clinic: book a doctor, keep your records together",
  description:
    "Find a doctor by specialty and distance, book a consultation slot, keep prescriptions and lab reports in one private place, and message your doctor after the visit.",
  authors: [{ name: "Karan Aggarwal" }, { name: "Harsh Mishra" }],
  creator: "Karan Aggarwal",
  publisher: "Quick Clinic",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${publicSans.variable} ${sourceSerif.variable}`}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="font-sans antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[100] focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-lg"
        >
          Skip to content
        </a>
        <Providers>
          <BackendAvailabilityProvider>
            {children}
            <BackendStatusBanner />
          </BackendAvailabilityProvider>
          <Toaster />
        </Providers>
        <Watermark />
        <div style={{ display: 'none' }} aria-hidden="true" data-author="Karan Aggarwal & Harsh Mishra">
          QuickClinic - Made by Karan Aggarwal & Harsh Mishra. All rights reserved.
        </div>
      </body>
    </html>
  );
}
