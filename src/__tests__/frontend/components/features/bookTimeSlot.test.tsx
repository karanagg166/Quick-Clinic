// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BookTimeSlot from '@/components/patient/bookTimeSlot';
import { useUserStore } from '@/store/userStore';

// Mock zustand user store
vi.mock('@/store/userStore', () => ({
  useUserStore: vi.fn(),
}));

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

// Mock toast helper
vi.mock('@/lib/toast', () => ({
  showToast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('BookTimeSlot Component - User Interaction & Component Test', () => {
  const mockDoctorId = 'doc_123';
  const mockSlots = [
    {
      id: 'slot_1',
      doctorId: mockDoctorId,
      date: '2026-10-10T00:00:00.000Z',
      startTime: '2026-10-10T10:00:00.000Z',
      endTime: '2026-10-10T10:15:00.000Z',
      status: 'AVAILABLE',
    },
    {
      id: 'slot_2',
      doctorId: mockDoctorId,
      date: '2026-10-10T00:00:00.000Z',
      startTime: '2026-10-10T10:15:00.000Z',
      endTime: '2026-10-10T10:30:00.000Z',
      status: 'AVAILABLE',
    },
    {
      id: 'slot_3',
      doctorId: mockDoctorId,
      date: '2026-10-10T00:00:00.000Z',
      startTime: '2026-10-10T10:30:00.000Z',
      endTime: '2026-10-10T10:45:00.000Z',
      status: 'BOOKED',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-10T08:00:00.000Z'));
    (useUserStore as any).mockImplementation((selector: any) =>
      selector({
        user: { id: 'user_pat_1', name: 'Patient Test' },
      })
    );

    // Mock global fetch
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/doctors/') && url.includes('/slots')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ slots: mockSlots }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({}),
      });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders date selector and fetches available slots', async () => {
    render(<BookTimeSlot doctorId={mockDoctorId} />);

    // Title should be visible
    await waitFor(() => {
      expect(screen.getByText(/Available Slots/i)).toBeDefined();
    });

    // Wait for slots to load
    await waitFor(() => {
      expect(screen.getByText('10:00 AM')).toBeDefined();
      expect(screen.getByText('10:15 AM')).toBeDefined();
    });
  });

  it('handles user slot selection with userEvent', async () => {
    const user = userEvent.setup();
    render(<BookTimeSlot doctorId={mockDoctorId} />);

    await waitFor(() => {
      expect(screen.getByText('10:00 AM')).toBeDefined();
    });

    const slotButton = screen.getByText('10:00 AM');
    await user.click(slotButton);

    // "Proceed to Book" button should now be enabled / visible
    const proceedButton = screen.getByRole('button', { name: /Proceed to Book/i });
    expect(proceedButton).toBeDefined();
  });

  it('keeps the slots of the newly picked date when the earlier date answers late', async () => {
    let releaseFirst: (value: unknown) => void = () => {};
    const lateSlot = { ...mockSlots[0], id: 'late_slot', startTime: '2026-10-10T11:00:00.000Z' };
    const freshSlot = {
      ...mockSlots[0],
      id: 'fresh_slot',
      date: '2026-10-12T00:00:00.000Z',
      startTime: '2026-10-12T12:00:00.000Z',
    };
    global.fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes('date=2026-10-12')) {
        return Promise.resolve({ ok: true, json: async () => ({ slots: [freshSlot] }) });
      }
      return new Promise((resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        releaseFirst = () => resolve({ ok: true, json: async () => ({ slots: [lateSlot] }) });
      });
    });

    render(<BookTimeSlot doctorId={mockDoctorId} />);
    const dateInput = await screen.findByLabelText(/Select Date/i);
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));

    fireEvent.change(dateInput, { target: { value: '2026-10-12' } });
    await screen.findByText('12:00 PM');

    await act(async () => {
      releaseFirst(undefined);
    });

    expect(screen.queryByText('11:00 AM')).toBeNull();
    expect(screen.getByText('12:00 PM')).toBeDefined();
  });
});
