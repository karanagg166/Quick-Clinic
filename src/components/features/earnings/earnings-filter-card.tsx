import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface EarningsFilters {
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
}

const FIELDS: Array<{ key: keyof EarningsFilters; label: string; type: "date" | "time" }> = [
  { key: "startDate", label: "Start Date", type: "date" },
  { key: "endDate", label: "End Date", type: "date" },
  { key: "startTime", label: "Start Time", type: "time" },
  { key: "endTime", label: "End Time", type: "time" },
];

export default function EarningsFilterCard({
  filters,
  onChange,
  onApply,
  loading,
}: {
  filters: EarningsFilters;
  onChange: (filters: EarningsFilters) => void;
  onApply: () => void;
  loading: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Filter Earnings</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-5"
          onSubmit={(e) => {
            e.preventDefault();
            onApply();
          }}
        >
          {FIELDS.map(({ key, label, type }) => (
            <div key={key} className="space-y-2">
              <Label htmlFor={key}>{label}</Label>
              <Input
                id={key}
                type={type}
                value={filters[key]}
                onChange={(e) => onChange({ ...filters, [key]: e.target.value })}
              />
            </div>
          ))}
          <div className="flex items-end">
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? "Loading..." : "Filter"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
