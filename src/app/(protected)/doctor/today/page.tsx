"use client";

import { useEffect, useState, useCallback } from "react";
import { useUserStore } from "@/store/userStore";
import type { DoctorAppointment } from "@/types/doctor";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import StatusBadge from "@/components/general/StatusBadge";
import { showToast } from "@/lib/toast";
import { useClockTick } from "@/hooks/useClockTick";
import { Calendar as CalendarIcon, CheckCircle2, UserX, MessageSquare, Clock, User, MapPin, CreditCard, ChevronLeft, ChevronRight, RotateCcw, Sparkles, Search } from "lucide-react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { addDaysToDateString, DEFAULT_CLINIC_TIMEZONE, formatAppointmentTime, formatCalendarDate, getAuthoritativeNow, getTodayInClinicTimezone, isLegacySlot } from "@/lib/dateUtils";

/** COMPLETED and NO_SHOW are only accepted by the API once the visit has started. */
function hasStarted(startTime?: string | null): boolean {
  const ms = new Date(startTime ?? "").getTime();
  return Number.isNaN(ms) || ms <= getAuthoritativeNow().getTime();
}

export default function DoctorTodayAppointmentsPage() {
  const doctorId = useUserStore((s) => s.doctorId);
  useClockTick(); // hasStarted() is time-dependent; keep an open page current
  const user = useUserStore((s) => s.user);

  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayInClinicTimezone());

  const [appointments, setAppointments] = useState<DoctorAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");

  const fetchTodayAppointments = useCallback(async () => {
    if (!doctorId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        doctorId,
        startDate: selectedDate,
        endDate: selectedDate,
      });

      const res = await fetch(`/api/doctors/${doctorId}/appointments?${params.toString()}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data)) {
        setAppointments(data);
      } else {
        setAppointments([]);
      }
    } catch (err) {
      console.error("Failed to load today's appointments", err);
      showToast.error("Failed to load today's schedule");
    } finally {
      setLoading(false);
    }
  }, [doctorId, selectedDate]);

  useEffect(() => {
    fetchTodayAppointments();
  }, [fetchTodayAppointments]);

  const handleUpdateStatus = async (
    appointmentId: string,
    newStatus: "CONFIRMED" | "COMPLETED" | "NO_SHOW" | "CANCELLED"
  ) => {
    if (!doctorId) return;
    setUpdatingId(appointmentId);

    try {
      const res = await fetch(`/api/doctors/${doctorId}/appointments/${appointmentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update appointment");
      }

      setAppointments((prev) =>
        prev.map((appt) =>
          appt.id === appointmentId ? { ...appt, status: newStatus } : appt
        )
      );

      if (newStatus === "COMPLETED") {
        showToast.success("Consultation completed! Rating prompt sent to patient's chat.");
      } else if (newStatus === "NO_SHOW") {
        showToast.info("Marked as No Show. Rebook invitation sent to patient's chat.");
      } else if (newStatus === "CANCELLED") {
        showToast.warning("Appointment cancelled and slot released.");
      } else if (newStatus === "CONFIRMED") {
        showToast.success("Visit confirmed.");
      }
    } catch (err: any) {
      showToast.error(err.message || "Failed to update appointment");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDateChange = (daysOffset: number) => {
    setSelectedDate((prev) => addDaysToDateString(prev, daysOffset));
  };

  const handleResetToToday = () => {
    setSelectedDate(getTodayInClinicTimezone());
  };

  const isToday = selectedDate === getTodayInClinicTimezone();

  // Stats calculation
  const totalCount = appointments.length;
  const confirmedCount = appointments.filter((a) => a.status === "CONFIRMED").length;
  const completedCount = appointments.filter((a) => a.status === "COMPLETED").length;
  const noShowCount = appointments.filter((a) => a.status === "NO_SHOW").length;
  const cancelledCount = appointments.filter((a) => a.status === "CANCELLED" || a.status === "EXPIRED").length;

  const filteredAppointments = appointments.filter((appt) => {
    const matchesSearch =
      searchQuery === "" ||
      appt.patientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      appt.patientString.toLowerCase().includes(searchQuery.toLowerCase()) ||
      appt.city.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesStatus = filterStatus === "ALL" || appt.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const formattedDateTitle = formatCalendarDate(selectedDate, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="container md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-card p-6 rounded-xl border shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl leading-tight text-foreground sm:text-3xl">Today</h1>
            {isToday && (
              <Badge variant="default" className="bg-success text-success-foreground gap-1 text-xs">
                <Sparkles className="w-3 h-3" /> Today
              </Badge>
            )}
          </div>
          <p className="text-muted-foreground text-sm mt-1">
            Manage your daily clinic patient queue, complete consultations, and record patient attendance.
          </p>
        </div>

        {/* Date Selector Navigation */}
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="icon"
            onClick={() => handleDateChange(-1)}
            title="Previous Day"
            className="rounded-xl"
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>

          <div className="flex items-center gap-2 bg-muted px-3 py-1.5 rounded-xl border">
            <CalendarIcon className="w-4 h-4 text-primary" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="bg-transparent text-sm font-medium text-foreground outline-none cursor-pointer"
            />
          </div>

          <Button
            variant="outline"
            size="icon"
            onClick={() => handleDateChange(1)}
            title="Next Day"
            className="rounded-xl"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>

          {!isToday && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleResetToToday}
              className="gap-1.5 rounded-xl text-xs font-medium"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Back to Today
            </Button>
          )}
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <Card
          onClick={() => setFilterStatus("ALL")}
          className={`cursor-pointer transition-all hover:border-primary/50 ${
            filterStatus === "ALL" ? "border-primary ring-2 ring-primary/20 bg-primary/5" : ""
          }`}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Bookings</p>
              <p className="text-2xl font-bold mt-0.5">{totalCount}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center text-muted-foreground font-semibold">
              {totalCount}
            </div>
          </CardContent>
        </Card>

        <Card
          onClick={() => setFilterStatus("CONFIRMED")}
          className={`cursor-pointer transition-all hover:border-success-line ${
            filterStatus === "CONFIRMED" ? "border-success-line ring-2 ring-success/30 bg-success-soft" : ""
          }`}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-success">Confirmed / Due</p>
              <p className="text-2xl font-bold text-success mt-0.5">{confirmedCount}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-success-soft text-success flex items-center justify-center font-bold">
              {confirmedCount}
            </div>
          </CardContent>
        </Card>

        <Card
          onClick={() => setFilterStatus("COMPLETED")}
          className={`cursor-pointer transition-all hover:border-primary/30 ${
            filterStatus === "COMPLETED" ? "border-primary ring-2 ring-ring bg-accent" : ""
          }`}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-primary">Completed</p>
              <p className="text-2xl font-bold text-primary mt-0.5">{completedCount}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-accent text-primary flex items-center justify-center font-bold">
              {completedCount}
            </div>
          </CardContent>
        </Card>

        <Card
          onClick={() => setFilterStatus("NO_SHOW")}
          className={`cursor-pointer transition-all hover:border-warning-line ${
            filterStatus === "NO_SHOW" ? "border-warning-line ring-2 ring-warning/30 bg-warning-soft" : ""
          }`}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-warning">Never Showed Up</p>
              <p className="text-2xl font-bold text-warning mt-0.5">{noShowCount}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-warning-soft text-warning flex items-center justify-center font-bold">
              {noShowCount}
            </div>
          </CardContent>
        </Card>

        <Card
          onClick={() => setFilterStatus("CANCELLED")}
          className={`cursor-pointer transition-all hover:border-danger-line ${
            filterStatus === "CANCELLED" ? "border-danger-line ring-2 ring-danger/30 bg-danger-soft" : ""
          }`}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-danger">Cancelled / Expired</p>
              <p className="text-2xl font-bold text-danger mt-0.5">{cancelledCount}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-danger-soft text-danger flex items-center justify-center font-bold">
              {cancelledCount}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input aria-label="Search patient name, email, city"
            placeholder="Search patient name, email, city..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 rounded-xl text-sm"
          />
        </div>

        <div className="text-xs text-muted-foreground font-medium">
          Showing {filteredAppointments.length} of {totalCount} consultations for{" "}
          <span className="font-semibold text-foreground">{formattedDateTitle}</span>
        </div>
      </div>

      {/* Appointment Queue List */}
      <div className="space-y-4">
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-36 w-full rounded-xl" />
            ))}
          </div>
        ) : filteredAppointments.length === 0 ? (
          <Card className="rounded-xl border-dashed">
            <CardContent className="p-12 text-center space-y-3">
              <div className="w-14 h-14 bg-muted rounded-full flex items-center justify-center mx-auto text-muted-foreground">
                <CalendarIcon className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-semibold text-foreground">No Appointments Found</h3>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                {totalCount === 0
                  ? `There are no scheduled patient appointments on ${formattedDateTitle}.`
                  : `No appointments match your filter (${filterStatus}) or search.`}
              </p>
              {filterStatus !== "ALL" && (
                <Button variant="outline" size="sm" onClick={() => setFilterStatus("ALL")} className="rounded-xl mt-2">
                  Clear Status Filter
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          filteredAppointments.map((appt) => {
            const isLegacy = isLegacySlot({ startTime: appt.appointmentTime });
            const timeString = appt.appointmentTime
              ? formatAppointmentTime(appt.appointmentTime, DEFAULT_CLINIC_TIMEZONE, {
                  includeTimezone: !isLegacy,
                  isLegacy,
                })
              : "N/A";

            const isUpdating = updatingId === appt.id;

            return (
              <Card
                key={appt.id}
                className="rounded-xl border transition-all overflow-hidden bg-card"
              >
                <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-5">
                  {/* Patient & Slot Info */}
                  <div className="space-y-3 flex-1">
                    <div className="flex items-center gap-3 flex-wrap">
                      <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold text-base shrink-0">
                        {appt.patientName?.charAt(0)?.toUpperCase() || "P"}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-bold text-foreground">{appt.patientName}</h3>
                          <StatusBadge status={appt.status} />
                        </div>
                        <p className="text-xs text-muted-foreground">{appt.patientString}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs text-muted-foreground">
                      <div className="flex items-center gap-1.5 bg-muted/50 px-2.5 py-1.5 rounded-lg">
                        <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span className="font-semibold text-foreground">{timeString}</span>
                      </div>

                      <div className="flex items-center gap-1.5 bg-muted/50 px-2.5 py-1.5 rounded-lg">
                        <User className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {appt.gender || "N/A"} • {appt.age || "N/A"} yrs
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 bg-muted/50 px-2.5 py-1.5 rounded-lg">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{appt.city || "Clinic"}</span>
                      </div>

                      <div className="flex items-center gap-1.5 bg-muted/50 px-2.5 py-1.5 rounded-lg">
                        <CreditCard className="w-3.5 h-3.5 shrink-0" />
                        <span>{appt.paymentMethod === "ONLINE" ? "Paid Online" : "Pay at Clinic"}</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 flex-wrap md:flex-nowrap shrink-0 border-t md:border-t-0 pt-3 md:pt-0">
                    <Button asChild variant="outline" size="sm" className="rounded-xl gap-1.5 text-xs"><Link href={`/doctor/chat`}><MessageSquare className="w-3.5 h-3.5 text-primary" /> Chat</Link></Button>

                    {appt.status === "CONFIRMED" && hasStarted(appt.appointmentTime) && (
                      <>
                        <Button
                          variant="default"
                          size="sm"
                          disabled={isUpdating}
                          onClick={() => handleUpdateStatus(appt.id, "COMPLETED")}
                          className="bg-success hover:bg-success/90 text-success-foreground rounded-xl gap-1.5 text-xs font-semibold shadow-xs"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {isUpdating ? "Updating..." : "Mark Completed"}
                        </Button>

                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isUpdating}
                          onClick={() => handleUpdateStatus(appt.id, "NO_SHOW")}
                          className="border-warning-line text-warning hover:bg-warning-soft rounded-xl gap-1.5 text-xs"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          Mark No Show
                        </Button>
                      </>
                    )}

                    {appt.status === "PENDING" && (
                      // A pending request has to be confirmed first; the API refuses PENDING -> COMPLETED.
                      <Button
                        size="sm"
                        disabled={isUpdating}
                        onClick={() => handleUpdateStatus(appt.id, "CONFIRMED")}
                      >
                        <CheckCircle2 aria-hidden="true" />
                        {isUpdating ? "Updating..." : "Confirm visit"}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
