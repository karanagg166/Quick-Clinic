// @vitest-environment happy-dom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import DoctorEarnings from "@/app/(protected)/doctor/earnings/page";
import { summaryStartDates } from "@/hooks/useEarningsSummary";
import { showToast } from "@/lib/toast";
import type { getClinicDateParts } from "@/lib/dateUtils";

vi.mock("@/store/userStore", () => ({
  useUserStore: (selector?: (s: { doctorId: string }) => unknown) => {
    const state = { doctorId: "doc_1" };
    return selector ? selector(state) : state;
  },
}));
vi.mock("@/lib/toast", () => ({ showToast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("@/components/doctor/EarningsChart", () => ({ default: () => null }));

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

type Routes = { earnings?: () => Promise<Response>; bank?: unknown; balance?: number };

function mockApi({ earnings, bank = null, balance = 2500 }: Routes = {}) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes("/earnings")) return earnings ? earnings() : json({ count: 0, total: 0, earnings: [] });
    if (url.endsWith("/balance")) return json({ balanceInRupees: balance });
    if (url.endsWith("/withdrawals")) return json([]);
    if (url.endsWith("/bank-details") && init?.method === "PATCH") return json({ ok: true });
    if (url.endsWith("/bank-details")) return json(bank ?? { bankAccountNumber: null, bankIFSC: null, bankAccountHolderName: null, bankName: null });
    return json({});
  }) as typeof fetch;
  return calls;
}

describe("doctor earnings page", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("stops loading and says so when the earnings request fails", async () => {
    mockApi({ earnings: () => Promise.reject(new TypeError("Failed to fetch")) });
    render(<DoctorEarnings />);

    await waitFor(() => expect(showToast.error).toHaveBeenCalled());
    expect((screen.getByRole("button", { name: "Filter" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("masks the saved account number", async () => {
    mockApi({ bank: { bankAccountNumber: "123456789012", bankIFSC: "SBIN0001234", bankAccountHolderName: "Dr A", bankName: "SBI" } });
    render(<DoctorEarnings />);

    expect(await screen.findByText("****9012")).toBeTruthy();
    expect(screen.queryByText("123456789012")).toBeNull();
  });

  it("saves new bank details and closes the form", async () => {
    const calls = mockApi();
    render(<DoctorEarnings />);

    fireEvent.click(await screen.findByRole("button", { name: "Add Bank Details" }));
    fireEvent.change(screen.getByLabelText("Bank Name *"), { target: { value: "SBI" } });
    fireEvent.change(screen.getByLabelText("Account Holder Name *"), { target: { value: "Dr A" } });
    fireEvent.change(screen.getByLabelText("Account Number *"), { target: { value: "123456789012" } });
    fireEvent.change(screen.getByLabelText("IFSC Code *"), { target: { value: "sbin0001234" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Bank Details" }));

    await waitFor(() => expect(showToast.success).toHaveBeenCalled());
    const patch = calls.find((c) => c.init?.method === "PATCH");
    expect(JSON.parse(String(patch?.init?.body))).toMatchObject({ bankIFSC: "SBIN0001234", bankName: "SBI" });
    expect(screen.queryByRole("button", { name: "Save Bank Details" })).toBeNull();
  });

  it("refuses a withdrawal larger than the balance before calling the API", async () => {
    const calls = mockApi({
      balance: 500,
      bank: { bankAccountNumber: "123456789012", bankIFSC: "SBIN0001234", bankAccountHolderName: "Dr A", bankName: "SBI" },
    });
    render(<DoctorEarnings />);

    await screen.findByText("****9012");
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw" }));
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "900" } });
    fireEvent.click(screen.getByRole("button", { name: "Request Withdrawal" }));

    await waitFor(() => expect(showToast.warning).toHaveBeenCalledWith(expect.stringContaining("up to")));
    expect(calls.some((c) => c.url.endsWith("/withdrawals") && c.init?.method === "POST")).toBe(false);
  });
});

describe("summaryStartDates", () => {
  it("counts the week from Sunday and the month and year from day one", () => {
    expect(summaryStartDates("2026-12-10", { year: 2026, month: 12, dayOfWeek: 3 } as ReturnType<typeof getClinicDateParts>)).toEqual({
      today: "2026-12-10",
      week: "2026-12-07",
      month: "2026-12-01",
      year: "2026-01-01",
    });
  });
});
