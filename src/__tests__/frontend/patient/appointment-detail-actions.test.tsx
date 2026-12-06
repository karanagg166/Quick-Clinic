// @vitest-environment happy-dom
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import AppointmentPage from "@/app/(protected)/patient/appointments/[appointmentId]/page";
import * as calendar from "@/lib/calendarInvite";

vi.mock("next/navigation", () => ({
  useParams: () => ({ appointmentId: "appt_1" }),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/store/userStore", () => ({
  useUserStore: (selector?: (s: any) => unknown) => {
    const state = { patientId: "pat_1", user: { id: "user_1" } };
    return selector ? selector(state) : state;
  },
}));
vi.mock("@/lib/toast", () => ({ showToast: { success: vi.fn(), error: vi.fn() } }));

function appointment(status: string, startTime: string) {
  const end = new Date(new Date(startTime).getTime() + 30 * 60_000).toISOString();
  return {
    id: "appt_1",
    doctorId: "doc_1",
    patientId: "pat_1",
    slotId: "slot_1",
    status,
    paymentMethod: "OFFLINE",
    transactionId: null,
    notes: null,
    city: null,
    state: null,
    bookedAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    isAppointmentOffline: true,
    doctor: {
      specialty: "CARDIOLOGIST",
      experience: 10,
      fees: 900,
      qualifications: [],
      user: { id: "doc_user", name: "Meera Iyer", email: "m@example.test", address: "Clinic Road", city: "Delhi", state: "Delhi" },
    },
    patient: {},
    slot: { id: "slot_1", date: startTime.slice(0, 10), startTime, endTime: end },
  };
}

function mockFetch(body: unknown) {
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => body });
}

describe("patient appointment detail actions", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("offers an .ics download for an upcoming visit, with the visit's real times and clinic address", async () => {
    mockFetch(appointment("CONFIRMED", "2999-01-05T04:30:00.000Z"));
    const download = vi.spyOn(calendar, "downloadCalendarEvent").mockImplementation(() => {});
    render(<AppointmentPage />);

    fireEvent.click(await screen.findByRole("button", { name: /Add to calendar/ }));

    expect(download).toHaveBeenCalledTimes(1);
    const [filename, ics] = download.mock.calls[0];
    expect(filename).toBe("quick-clinic-visit-appt_1.ics");
    expect(ics).toContain("DTSTART:29990105T043000Z");
    expect(ics).toContain("DTEND:29990105T050000Z");
    expect(ics).toContain("SUMMARY:Visit with Dr. Meera Iyer");
    expect(ics).toContain("LOCATION:Clinic Road\\, Delhi\\, Delhi");
  });

  it("does not offer a calendar file for a cancelled or past visit, but still offers printing", async () => {
    mockFetch(appointment("CANCELLED", "2999-01-05T04:30:00.000Z"));
    const { unmount } = render(<AppointmentPage />);
    expect(await screen.findByRole("button", { name: /Print summary/ })).toBeDefined();
    expect(screen.queryByRole("button", { name: /Add to calendar/ })).toBeNull();
    unmount();

    mockFetch(appointment("CONFIRMED", "2020-01-05T04:30:00.000Z"));
    render(<AppointmentPage />);
    await screen.findByRole("button", { name: /Print summary/ });
    expect(screen.queryByRole("button", { name: /Add to calendar/ })).toBeNull();
  });

  it("prints the summary with the browser's print dialog", async () => {
    mockFetch(appointment("COMPLETED", "2020-01-05T04:30:00.000Z"));
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<AppointmentPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Print summary/ }));
    expect(print).toHaveBeenCalled();
  });

  it("links a finished visit back to the same doctor's booking page", async () => {
    mockFetch(appointment("COMPLETED", "2020-01-05T04:30:00.000Z"));
    render(<AppointmentPage />);
    const link = await screen.findByRole("link", { name: /Book again/ });
    expect(link.getAttribute("href")).toBe("/patient/doctor/doc_1");
  });

  it("does not offer Book again while the visit is still upcoming", async () => {
    mockFetch(appointment("CONFIRMED", "2999-01-05T04:30:00.000Z"));
    render(<AppointmentPage />);
    await screen.findByRole("button", { name: /Print summary/ });
    expect(screen.queryByRole("link", { name: /Book again/ })).toBeNull();
  });
});
