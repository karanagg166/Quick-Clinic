// @vitest-environment happy-dom
import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { formatMinutesToHours, isSlotEditable, mondayOf, shiftDate } from "@/components/doctor/schedule/overview/format";
import { useScheduleOverview } from "@/hooks/useScheduleOverview";
import SlotDialog from "@/components/doctor/schedule/overview/SlotDialog";
import type { SlotItem } from "@/components/doctor/schedule/overview/types";

vi.mock("@/lib/toast", () => ({ showToast: { success: vi.fn(), error: vi.fn() } }));

describe("schedule date helpers", () => {
  it("shifts calendar dates across month and year ends", () => {
    expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("finds the Monday of a week, treating Sunday as its last day", () => {
    expect(mondayOf("2026-12-06")).toBe("2026-11-30"); // Sunday
    expect(mondayOf("2026-12-07")).toBe("2026-12-07"); // Monday
    expect(mondayOf("2026-12-10")).toBe("2026-12-07");
  });

  it("formats minutes as hours and minutes", () => {
    expect(formatMinutesToHours(240)).toBe("4h");
    expect(formatMinutesToHours(80)).toBe("1h 20m");
    expect(formatMinutesToHours(15)).toBe("15m");
  });

  it("lets doctors edit only open and closed slots", () => {
    expect(isSlotEditable("AVAILABLE")).toBe(true);
    expect(isSlotEditable("UNAVAILABLE")).toBe(true);
    expect(isSlotEditable("BOOKED")).toBe(false);
    expect(isSlotEditable("HELD")).toBe(false);
    expect(isSlotEditable("ON_LEAVE")).toBe(false);
  });
});

describe("useScheduleOverview", () => {
  it("asks the week endpoint for the Monday of the picked date", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ days: [], weekMetrics: null }) });
    renderHook(() => useScheduleOverview("doc_1", { view: "week", date: "2026-12-10", year: 2026, month: 12 }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect((global.fetch as any).mock.calls[0][0]).toBe("/api/doctors/doc_1/schedule/overview?view=week&startDate=2026-12-07");
  });

  it("keeps the newest day when an older day's response arrives late", async () => {
    let releaseOld: () => void = () => {};
    global.fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes("date=2026-12-07")) {
        return Promise.resolve({ ok: true, json: async () => ({ slots: [{ id: "new" }], timelineBlocks: [], metrics: null }) });
      }
      return new Promise((resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        releaseOld = () => resolve({ ok: true, json: async () => ({ slots: [{ id: "old" }], timelineBlocks: [], metrics: null }) });
      });
    });
    const { result, rerender } = renderHook(
      ({ date }) => useScheduleOverview("doc_1", { view: "day", date, year: 2026, month: 12 }),
      { initialProps: { date: "2026-12-06" } },
    );
    rerender({ date: "2026-12-07" });
    await waitFor(() => expect(result.current.day.slots[0]?.id).toBe("new"));
    await act(async () => releaseOld());
    expect(result.current.day.slots[0]?.id).toBe("new");
    expect(result.current.loading).toBe(false);
  });
});

describe("SlotDialog", () => {
  const base: SlotItem = {
    id: "slot_1",
    startTime: "2026-12-07T04:30:00.000Z",
    endTime: "2026-12-07T05:00:00.000Z",
    status: "AVAILABLE",
  };

  beforeEach(() => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
  });

  it("closes an open slot with a single PATCH and reloads the schedule", async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();
    render(<SlotDialog doctorId="doc_1" slot={base} onClose={onClose} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole("button", { name: "Close this slot" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const [url, init] = (global.fetch as any).mock.calls[0];
    expect(url).toBe("/api/doctors/doc_1/slots");
    expect(JSON.parse(init.body)).toEqual({ slotId: "slot_1", status: "UNAVAILABLE" });
    expect(onClose).toHaveBeenCalled();
  });

  it("offers no status change for a booked slot", () => {
    render(
      <SlotDialog
        doctorId="doc_1"
        slot={{ ...base, status: "BOOKED", appointment: { id: "appt_1", status: "CONFIRMED", patient: { user: { name: "Asha" } } } }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: /Close this slot|Open for booking/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Open visit/ }).getAttribute("href")).toBe("/doctor/appointments/appt_1");
  });
});
