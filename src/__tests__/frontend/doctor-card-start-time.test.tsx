// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import DoctorAppointmentCard from "@/components/doctor/appointmentCard";
import type { DoctorAppointment } from "@/types/doctor";

vi.mock("@/store/userStore", () => ({
  useUserStore: (selector: (state: unknown) => unknown) => selector({ doctorId: "doc_101", role: "DOCTOR" }),
}));
vi.mock("@/lib/toast", () => ({ showToast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => {
  vi.useRealTimers();
});

describe("doctor appointment card", () => {
  it("offers Complete and No Show once the visit starts, without a reload", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date("2030-01-05T04:59:00.000Z"));
    const appointment: DoctorAppointment = {
      id: "appt_soon",
      patientId: "pat_1",
      patientName: "Soon Patient",
      patientGender: "FEMALE",
      patientAge: 31,
      appointmentDate: "2030-01-05",
      appointmentTime: "2030-01-05T05:00:00.000Z",
      status: "CONFIRMED",
      paymentMethod: "OFFLINE",
      fees: 800,
    };
    render(<DoctorAppointmentCard appointment={appointment} onStatusUpdate={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Complete" })).toBeNull();
    act(() => {
      vi.advanceTimersByTime(90_000);
    });
    expect(screen.getByRole("button", { name: "Complete" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "No Show" })).toBeTruthy();
  });
});
