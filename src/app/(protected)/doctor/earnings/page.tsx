"use client";

import { useState, useEffect } from "react";
import { Wallet, ArrowDownCircle } from "lucide-react";
import { useUserStore } from "@/store/userStore";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { showToast } from "@/lib/toast";
import { formatRupees } from "@/lib/utils";
import PageHeader from "@/components/general/PageHeader";
import EmptyState from "@/components/general/EmptyState";
import EnhancedSkeleton from "@/components/general/EnhancedSkeleton";
import EarningsChart from "@/components/doctor/EarningsChart";
import EarningsSummaryCards from "@/components/features/earnings/earnings-summary-cards";
import PayoutHistory, { type Withdrawal } from "@/components/features/earnings/payout-history";
import WithdrawalForm from "@/components/features/earnings/withdrawal-form";
import BankDetailsCard, { type BankDetails } from "@/components/features/earnings/bank-details-card";
import EarningsFilterCard, { type EarningsFilters } from "@/components/features/earnings/earnings-filter-card";
import { useEarningsSummary } from "@/hooks/useEarningsSummary";

type EarningsResult = {
  count: number;
  total: number;
  earnings?: Array<{ id: string; earned: number; patientName: string; appointmentDateTime: string }>;
};

export default function DoctorEarnings() {
  const doctorId = useUserStore((s) => s.doctorId);
  const summary = useEarningsSummary(doctorId);

  const [filters, setFilters] = useState<EarningsFilters>({ startDate: "", endDate: "", startTime: "", endTime: "" });
  const [data, setData] = useState<EarningsResult | null>(null);
  const [loading, setLoading] = useState(false);

  const [balance, setBalance] = useState<number | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(true);
  const [bankDetails, setBankDetails] = useState<BankDetails | null>(null);
  const [loadingBankDetails, setLoadingBankDetails] = useState(true);
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [loadingWithdrawals, setLoadingWithdrawals] = useState(true);

  const [showBankForm, setShowBankForm] = useState(false);
  const [showWithdrawalForm, setShowWithdrawalForm] = useState(false);
  const [creatingWithdrawal, setCreatingWithdrawal] = useState(false);
  const [withdrawalAmount, setWithdrawalAmount] = useState("");

  const fetchEarnings = async () => {
    if (!doctorId) return;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) params.append(key, value);
    setLoading(true);
    try {
      const res = await fetch(`/api/doctors/${doctorId}/earnings?${params.toString()}`);
      const json = await res.json().catch(() => ({}));
      if (res.ok) setData(json);
      else showToast.error(json.error || "Failed to fetch earnings");
    } catch {
      showToast.error("We could not reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  // Fetch balance
  const fetchBalance = async () => {
    if (!doctorId) return;
    try {
      setLoadingBalance(true);
      const response = await fetch(`/api/doctors/${doctorId}/balance`, {
        credentials: 'include',
      });
      if (response.ok) {
        const data = await response.json();
        setBalance(data.balanceInRupees);
      }
    } catch (error) {
      console.error('Failed to fetch balance:', error);
    } finally {
      setLoadingBalance(false);
    }
  };

  // Fetch bank details
  const fetchBankDetails = async () => {
    if (!doctorId) return;
    try {
      setLoadingBankDetails(true);
      const response = await fetch(`/api/doctors/${doctorId}/bank-details`, {
        credentials: 'include',
      });
      if (response.ok) {
        const data = await response.json();
        setBankDetails(data);
      }
    } catch (error) {
      console.error('Failed to fetch bank details:', error);
    } finally {
      setLoadingBankDetails(false);
    }
  };

  // Fetch withdrawals
  const fetchWithdrawals = async () => {
    if (!doctorId) return;
    try {
      setLoadingWithdrawals(true);
      const response = await fetch(`/api/doctors/${doctorId}/withdrawals`, {
        credentials: 'include',
      });
      if (response.ok) {
        const data = await response.json();
        setWithdrawals(data);
      }
    } catch (error) {
      console.error('Failed to fetch withdrawals:', error);
    } finally {
      setLoadingWithdrawals(false);
    }
  };

  // Create withdrawal
  const handleCreateWithdrawal = async () => {
    if (!doctorId) return;
    
    const amount = parseFloat(withdrawalAmount);
    if (isNaN(amount) || amount <= 0) {
      showToast.warning('Please enter a valid amount');
      return;
    }

    if (amount < 100) {
      showToast.warning('Minimum withdrawal amount is ₹100');
      return;
    }

    if (balance !== null && amount > balance) {
      showToast.warning(`You can withdraw up to ${formatRupees(balance)}`);
      return;
    }

    if (!bankDetails?.bankAccountNumber) {
      showToast.warning('Please add bank details first');
      setShowBankForm(true);
      return;
    }

    try {
      setCreatingWithdrawal(true);
      const response = await fetch(`/api/doctors/${doctorId}/withdrawals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount }),
        credentials: 'include',
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to create withdrawal request');
      }

      showToast.success('Withdrawal request created successfully');
      setWithdrawalAmount("");
      setShowWithdrawalForm(false);
      await fetchBalance();
      await fetchWithdrawals();
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to create withdrawal request';
      showToast.error(errorMessage);
    } finally {
      setCreatingWithdrawal(false);
    }
  };

  useEffect(() => {
    if (!doctorId) return;
    fetchEarnings();
    fetchBalance();
    fetchBankDetails();
    fetchWithdrawals();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doctorId]);

  const startWithdrawal = () => {
    if (!bankDetails?.bankAccountNumber) {
      setShowBankForm(true);
      showToast.warning('Please add bank details first');
    } else {
      setShowWithdrawalForm(true);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Earnings" description="What you have earned, what you can withdraw, and where it goes." />

      <EarningsSummaryCards summaryData={summary.summary} loadingSummary={summary.loading} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet className="size-5" aria-hidden="true" />
            Current Balance
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {loadingBalance ? (
            <Skeleton className="h-12 w-48" />
          ) : (
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-3xl font-semibold tabular-nums text-foreground sm:text-4xl">{formatRupees(balance)}</p>
                <p className="mt-1 text-sm text-muted-foreground">Available for withdrawal (minimum ₹100)</p>
              </div>
              <Button onClick={startWithdrawal} disabled={!balance || balance < 100 || showWithdrawalForm} className="w-full sm:w-auto">
                <ArrowDownCircle aria-hidden="true" />
                Withdraw
              </Button>
            </div>
          )}
          {showWithdrawalForm && (
            <WithdrawalForm
              withdrawalAmount={withdrawalAmount}
              creatingWithdrawal={creatingWithdrawal}
              onAmountChange={setWithdrawalAmount}
              onSubmit={handleCreateWithdrawal}
              onCancel={() => {
                setShowWithdrawalForm(false);
                setWithdrawalAmount("");
              }}
            />
          )}
        </CardContent>
      </Card>

      <BankDetailsCard
        doctorId={doctorId}
        details={bankDetails}
        loading={loadingBankDetails}
        formOpen={showBankForm}
        onFormOpenChange={setShowBankForm}
        onSaved={fetchBankDetails}
      />

      <PayoutHistory withdrawals={withdrawals} loadingWithdrawals={loadingWithdrawals} />

      <EarningsFilterCard filters={filters} onChange={setFilters} onApply={fetchEarnings} loading={loading} />

      {loading && (
        <div className="space-y-6">
          <EnhancedSkeleton variant="card" />
          <EnhancedSkeleton variant="card" />
        </div>
      )}

      {!loading && data?.count === 0 && (
        <EmptyState
          icon={Wallet}
          title="No earnings found"
          description="No earnings found for the selected filters. Try adjusting your date range or check back later."
        />
      )}

      {!loading && data && data.count > 0 && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Earnings Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-sm text-muted-foreground">Appointments</dt>
                  <dd className="text-2xl font-semibold tabular-nums text-foreground">{data.count}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Total earned</dt>
                  <dd className="text-2xl font-semibold tabular-nums text-foreground">{formatRupees(data.total)}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          {data.earnings && data.earnings.length > 0 && <EarningsChart data={{ earnings: data.earnings }} />}
        </div>
      )}
    </div>
  );
}
