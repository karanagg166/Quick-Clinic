import { DEFAULT_CLINIC_TIMEZONE, formatAppointmentTime, isLegacySlot } from "@/lib/dateUtils";
import type { SlotStatus } from "./types";

export function formatSlotTime(dateStr: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  return formatAppointmentTime(d, DEFAULT_CLINIC_TIMEZONE, {
    includeTimezone: false,
    isLegacy: isLegacySlot({ startTime: d }),
  });
}

export function formatMinutesToHours(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** Shifts a YYYY-MM-DD calendar date by whole days without touching time zones. */
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The Monday that starts the week containing this calendar date. */
export function mondayOf(date: string): string {
  const day = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  return shiftDate(date, day === 0 ? -6 : 1 - day);
}

export const SLOT_STATUS_LABEL: Record<SlotStatus, string> = {
  AVAILABLE: "Open",
  HELD: "Held",
  BOOKED: "Booked",
  UNAVAILABLE: "Closed",
  CANCELLED: "Cancelled",
  ON_LEAVE: "On leave",
};

/** Slots a doctor may change by hand. Booked and held slots belong to a patient's checkout. */
export function isSlotEditable(status: SlotStatus): boolean {
  return status === "AVAILABLE" || status === "UNAVAILABLE";
}
