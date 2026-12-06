"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { CreditCard } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { showToast } from "@/lib/toast";

export interface BankDetails {
  bankAccountNumber: string | null;
  bankIFSC: string | null;
  bankAccountHolderName: string | null;
  bankName: string | null;
}

type BankForm = { bankAccountNumber: string; bankIFSC: string; bankAccountHolderName: string; bankName: string };

const formFrom = (details: BankDetails | null): BankForm => ({
  bankAccountNumber: details?.bankAccountNumber ?? "",
  bankIFSC: details?.bankIFSC ?? "",
  bankAccountHolderName: details?.bankAccountHolderName ?? "",
  bankName: details?.bankName ?? "",
});

/** Shows the payout account (masked) and the form to add or change it. */
export default function BankDetailsCard({
  doctorId,
  details,
  loading,
  formOpen,
  onFormOpenChange,
  onSaved,
  children,
}: {
  doctorId: string | null;
  details: BankDetails | null;
  loading: boolean;
  formOpen: boolean;
  onFormOpenChange: (open: boolean) => void;
  onSaved: () => void | Promise<void>;
  children?: ReactNode;
}) {
  const [form, setForm] = useState<BankForm>(() => formFrom(details));
  const [saving, setSaving] = useState(false);

  // Start every edit from the saved values, so a cancelled edit leaves nothing behind.
  const [wasOpen, setWasOpen] = useState(formOpen);
  if (formOpen !== wasOpen) {
    setWasOpen(formOpen);
    if (formOpen) setForm(formFrom(details));
  }

  const save = async () => {
    if (!doctorId || saving) return;
    if (!form.bankAccountNumber || !form.bankIFSC || !form.bankAccountHolderName || !form.bankName) {
      showToast.warning("Please fill all bank details");
      return;
    }
    try {
      setSaving(true);
      const response = await fetch(`/api/doctors/${doctorId}/bank-details`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
        credentials: "include",
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "Failed to save bank details");
      }
      showToast.success("Bank details saved successfully");
      onFormOpenChange(false);
      await onSaved();
    } catch (error: unknown) {
      showToast.error(error instanceof Error ? error.message : "Failed to save bank details");
    } finally {
      setSaving(false);
    }
  };

  const field = (id: string, label: string, key: keyof BankForm, extra: Partial<ComponentProps<typeof Input>> = {}) => (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: key === "bankIFSC" ? e.target.value.toUpperCase() : e.target.value })}
        {...extra}
      />
    </div>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CreditCard className="size-5" aria-hidden="true" />
          Bank Details
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <Skeleton className="h-32" />
        ) : details?.bankAccountNumber ? (
          <div className="space-y-4">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                ["Account holder", details.bankAccountHolderName],
                ["Account number", `****${details.bankAccountNumber.slice(-4)}`],
                ["IFSC code", details.bankIFSC],
                ["Bank name", details.bankName],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            {!formOpen && (
              <Button variant="outline" onClick={() => onFormOpenChange(true)}>
                Update Bank Details
              </Button>
            )}
          </div>
        ) : (
          !formOpen && (
            <div>
              <p className="mb-4 text-sm text-muted-foreground">Add your bank details to enable withdrawals</p>
              <Button onClick={() => onFormOpenChange(true)}>Add Bank Details</Button>
            </div>
          )
        )}

        {formOpen && (
          <div className="space-y-4 rounded-lg border bg-muted p-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {field("bankName", "Bank Name *", "bankName", { placeholder: "e.g., State Bank of India" })}
              {field("accountHolder", "Account Holder Name *", "bankAccountHolderName", { placeholder: "Account holder name", autoComplete: "name" })}
              {field("accountNumber", "Account Number *", "bankAccountNumber", { placeholder: "Account number", inputMode: "numeric" })}
              {field("ifsc", "IFSC Code *", "bankIFSC", { placeholder: "e.g., SBIN0001234", maxLength: 11 })}
            </div>
            <div className="flex gap-2">
              <Button onClick={save} disabled={saving} className="flex-1">
                {saving ? "Saving..." : "Save Bank Details"}
              </Button>
              <Button variant="outline" onClick={() => onFormOpenChange(false)} disabled={saving}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {children}
      </CardContent>
    </Card>
  );
}
