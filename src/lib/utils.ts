import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** "Kavya Mehta" and "Dr. Kavya Mehta" both render as "Dr. Kavya Mehta". */
export function doctorDisplayName(name?: string | null): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "Doctor";
  return /^dr\.?\s/i.test(trimmed) ? trimmed : `Dr. ${trimmed}`;
}

/** Indian-grouped rupee amount without decimals, e.g. 42600 -> "₹42,600". */
export function formatRupees(amount?: number | null): string {
  const value = Number(amount);
  if (!Number.isFinite(value)) return "₹0";
  return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}
