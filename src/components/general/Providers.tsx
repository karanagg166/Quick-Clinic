"use client";

import { ThemeProvider } from "next-themes";
import { MotionConfig } from "framer-motion";

/** App-wide client providers: colour theme (follows the OS by default) and motion preferences. */
export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </ThemeProvider>
  );
}
