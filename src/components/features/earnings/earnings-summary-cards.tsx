import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TrendingUp, CalendarDays } from "lucide-react";

export default function EarningsSummaryCards({ summaryData, loadingSummary }: {
  summaryData: { today: number; week: number; month: number; year: number };
  loadingSummary: boolean;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[
        { label: "Today", value: summaryData.today, icon: <TrendingUp className="w-5 h-5 text-blue-500" /> },
        { label: "This Week", value: summaryData.week, icon: <CalendarDays className="w-5 h-5 text-green-500" /> },
        { label: "This Month", value: summaryData.month, icon: <CalendarDays className="w-5 h-5 text-purple-500" /> },
        { label: "This Year", value: summaryData.year, icon: <CalendarDays className="w-5 h-5 text-orange-500" /> },
      ].map((stat, i) => (
        <Card key={i} className="border shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {stat.label}
            </CardTitle>
            {stat.icon}
          </CardHeader>
          <CardContent>
            {loadingSummary ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <div className="text-2xl font-bold">₹{stat.value.toLocaleString()}</div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
