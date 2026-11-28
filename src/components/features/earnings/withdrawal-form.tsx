import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function WithdrawalForm({
  withdrawalAmount, creatingWithdrawal, onAmountChange, onSubmit, onCancel,
}: {
  withdrawalAmount: string;
  creatingWithdrawal: boolean;
  onAmountChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="mt-4 p-4 border rounded-lg space-y-4 bg-gray-50">
      <div>
        <Label htmlFor="withdrawalAmount">Withdrawal Amount (₹) *</Label>
        <Input
          id="withdrawalAmount"
          type="number"
          value={withdrawalAmount}
          onChange={(e) => onAmountChange(e.target.value)}
          placeholder="Enter amount (minimum ₹100)"
          min="100"
        />
        <p className="text-xs text-muted-foreground mt-1">
          Minimum withdrawal: ₹100
        </p>
      </div>
      <div className="flex gap-2">
        <Button
          onClick={onSubmit}
          disabled={creatingWithdrawal || !withdrawalAmount || parseFloat(withdrawalAmount) < 100}
          className="flex-1"
        >
          {creatingWithdrawal ? 'Processing...' : 'Request Withdrawal'}
        </Button>
        <Button
          variant="outline"
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
