import type { Metadata } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import Watermark from "@/components/general/Watermark";
import { BackendAvailabilityProvider } from "@/context/backend-availability-context";
import { BackendStatusBanner } from "@/components/general/BackendStatusBanner";

const ibmPlexSans = IBM_Plex_Sans({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-ibm-plex",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://quick-clinic-nine.vercel.app"),
  title: "QuickClinic - Modern Healthcare Platform",
  description: "Connect with doctors, manage appointments, and access healthcare services seamlessly",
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
    <html lang="en" className={ibmPlexSans.variable} data-scroll-behavior="smooth">
      <body className={`${ibmPlexSans.className} antialiased`}>
        <BackendAvailabilityProvider>
          {children}
          <BackendStatusBanner />
        </BackendAvailabilityProvider>
        <Toaster />
        <Watermark />
        <div style={{ display: 'none' }} aria-hidden="true" data-author="Karan Aggarwal & Harsh Mishra">
          QuickClinic - Made by Karan Aggarwal & Harsh Mishra. All rights reserved.
        </div>
      </body>
    </html>
  );
}
