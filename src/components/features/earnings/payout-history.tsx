import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import StatusBadge from "@/components/general/StatusBadge";
import { History } from "lucide-react";

export interface Withdrawal {
  id: string;
  amount: number;
  amountInRupees: number;
  currency: string;
  status: string;
  bankAccountNumber: string;
  bankIFSC: string;
  bankAccountHolderName: string;
  bankName: string;
  razorpayPayoutId: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
  processedAt: string | null;
}

export default function PayoutHistory({ withdrawals, loadingWithdrawals }: {
  withdrawals: Withdrawal[];
  loadingWithdrawals: boolean;
}) {
  return (
    <Card className="border shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="w-5 h-5" />
          Withdrawal History
        </CardTitle>
      </CardHeader>
      <CardContent>
        {loadingWithdrawals ? (
          <Skeleton className="h-32" />
        ) : withdrawals.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            No withdrawal requests yet
          </p>
        ) : (
          <div className="space-y-4">
            {withdrawals.map((withdrawal) => (
              <div
                key={withdrawal.id}
                className="p-4 border rounded-lg flex items-center justify-between"
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2">
                    <p className="font-semibold">₹{withdrawal.amountInRupees.toFixed(2)}</p>
                    <StatusBadge status={withdrawal.status.toLowerCase()} showIcon={true} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {new Date(withdrawal.createdAt).toLocaleString()}
                  </p>
                  {withdrawal.failureReason && (
                    <p className="text-xs text-red-600 mt-1">
                      Reason: {withdrawal.failureReason}
                    </p>
                  )}
                </div>
                {withdrawal.razorpayPayoutId && (
                  <p className="text-xs text-muted-foreground">
                    Payout ID: {withdrawal.razorpayPayoutId}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
