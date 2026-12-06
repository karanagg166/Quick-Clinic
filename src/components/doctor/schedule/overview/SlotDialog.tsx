"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { showToast } from "@/lib/toast";
import { SLOT_STATUS_LABEL, formatSlotTime, isSlotEditable } from "./format";
import type { SlotItem, SlotStatus } from "./types";

interface SlotDialogProps {
  doctorId: string | null | undefined;
  slot: SlotItem | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

/** Quick edit for one slot: close an open slot for a break, or open a closed one again. */
export default function SlotDialog({ doctorId, slot, onClose, onSaved }: SlotDialogProps) {
  const [saving, setSaving] = useState(false);
  const editable = slot ? isSlotEditable(slot.status) : false;
  const target: SlotStatus | null = slot?.status === "AVAILABLE" ? "UNAVAILABLE" : slot?.status === "UNAVAILABLE" ? "AVAILABLE" : null;

  const save = async () => {
    if (!doctorId || !slot || !target) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/doctors/${doctorId}/slots`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ slotId: slot.id, status: target }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "We could not change this slot. Refresh and try again.");
      }
      showToast.success(target === "AVAILABLE" ? "Slot opened for booking" : "Slot closed");
      await onSaved();
      onClose();
    } catch (cause) {
      showToast.error(cause instanceof Error ? cause.message : "We could not change this slot.");
    } finally {
      setSaving(false);
    }
  };

  const patient = slot?.appointment?.patient?.user;

  return (
    <Dialog open={Boolean(slot)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-sans tracking-normal">
            {slot ? `${formatSlotTime(slot.startTime)} – ${formatSlotTime(slot.endTime)}` : "Slot"}
          </DialogTitle>
          <DialogDescription>
            {slot ? `Currently ${SLOT_STATUS_LABEL[slot.status].toLowerCase()}.` : ""}
            {slot && !editable && slot.status !== "BOOKED" && slot.status !== "HELD"
              ? " Leave days are changed from Leave management."
              : ""}
          </DialogDescription>
        </DialogHeader>

        {slot?.appointment && (
          <div className="rounded-md border bg-muted p-3 text-sm">
            <p className="font-medium text-foreground">{patient?.name || "Patient"}</p>
            {patient?.phoneNo && <p className="text-muted-foreground">{patient.phoneNo}</p>}
            <Link
              href={`/doctor/appointments/${slot.appointment.id}`}
              className="mt-2 inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              Open visit
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        )}
        {slot && (slot.status === "BOOKED" || slot.status === "HELD") && (
          <p className="text-sm text-muted-foreground">
            This slot belongs to a patient&apos;s booking. To free it, cancel the visit from its page.
          </p>
        )}

        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              {editable ? "Keep as is" : "Close"}
            </Button>
          </DialogClose>
          {editable && target && (
            <Button type="button" onClick={save} disabled={saving}>
              {saving ? "Saving..." : target === "AVAILABLE" ? "Open for booking" : "Close this slot"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
