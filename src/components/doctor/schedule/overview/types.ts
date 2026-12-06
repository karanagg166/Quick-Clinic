export type SlotStatus = "AVAILABLE" | "HELD" | "BOOKED" | "UNAVAILABLE" | "CANCELLED" | "ON_LEAVE";

export interface PatientInfo {
  name?: string;
  email?: string;
  phoneNo?: string;
  gender?: string;
  age?: number;
}

export interface AppointmentInfo {
  id: string;
  status: string;
  patient?: { user?: PatientInfo };
}

export interface SlotItem {
  id: string;
  startTime: string;
  endTime: string;
  status: SlotStatus;
  appointment?: AppointmentInfo | null;
}

export interface TimelineBlock {
  type: "BUSY" | "FREE" | "BLOCKED" | "ON_LEAVE";
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
  slotCount: number;
  bookedCount: number;
  title: string;
  description: string;
  status: SlotStatus;
  slots: SlotItem[];
}

export interface DayMetrics {
  totalSlots: number;
  availableCount: number;
  bookedCount: number;
  heldCount: number;
  unavailableCount: number;
  onLeaveCount: number;
  totalWorkingMinutes: number;
  freeMinutes: number;
  busyMinutes: number;
  occupancyPercentage: number;
  nextAppointmentTime?: string;
}

export interface WeekDayItem {
  date: string;
  dayName: string;
  metrics: DayMetrics;
  slotsCount: number;
  bookedCount: number;
  availableCount: number;
  timelineBlocks: TimelineBlock[];
}

export interface WeekMetrics {
  totalSlots: number;
  totalBooked: number;
  totalAvailable: number;
  occupancyRate: number;
}

export interface MonthDayItem {
  date: string;
  dayNumber: number;
  dayName: string;
  dayOfWeek?: number;
  totalSlots: number;
  bookedCount: number;
  availableCount: number;
  unavailableCount: number;
  isLeave: boolean;
  statusSummary?: "ON_LEAVE" | "BOOKED" | "FREE_WHOLE_DAY";
  occupancyRate: number;
}

export type ScheduleView = "day" | "week" | "month";
