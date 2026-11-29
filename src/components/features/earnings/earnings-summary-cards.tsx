import StatStrip from "@/components/general/StatStrip";
import { formatRupees } from "@/lib/utils";

/** Earnings for today, this week, this month and this year, as one ruled strip. */
export default function EarningsSummaryCards({ summaryData, loadingSummary }: {
  summaryData: { today: number; week: number; month: number; year: number };
  loadingSummary: boolean;
}) {
  return (
    <StatStrip
      loading={loadingSummary}
      items={[
        { label: "Today", value: formatRupees(summaryData.today) },
        { label: "This Week", value: formatRupees(summaryData.week) },
        { label: "This Month", value: formatRupees(summaryData.month) },
        { label: "This Year", value: formatRupees(summaryData.year) },
      ]}
    />
  );
}
