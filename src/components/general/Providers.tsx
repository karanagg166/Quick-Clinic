"use client";

import { ThemeProvider } from "next-themes";

/**
 * App-wide client providers. The colour theme follows the OS by default.
 * Reduced motion is honoured in CSS (globals.css), so no animation library ships in the root bundle.
 */
export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </ThemeProvider>
  );
}
