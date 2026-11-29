"use client";

import { useEffect, useState, useRef } from "react";
import { useUserStore } from "@/store/userStore";
import AppointmentCard from "@/components/doctor/appointmentCard";
import type { DoctorAppointment } from "@/types/doctor";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { io, Socket } from "socket.io-client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function DoctorAppointmentsPage() {
  const doctorId = useUserStore((s) => s.doctorId);
  const userId = useUserStore((s) => s.user?.id);
  const socketRef = useRef<Socket | null>(null);

  const [appointments, setAppointments] = useState<DoctorAppointment[]>([]);
  const [loading, setLoading] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);

  // Existing Filters
  const [patientName, setPatientName] = useState("");
  const [patientEmail, setPatientEmail] = useState("");
  const [gender, setGender] = useState("");
  const [city, setCity] = useState("");
  const [age, setAge] = useState("");

  const [status, setStatus] = useState("");

  // NEW filters
  const [startDate, setStartDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endDate, setEndDate] = useState("");
  const [endTime, setEndTime] = useState("");

  const [paymentMethod, setPaymentMethod] = useState("");

  const fetchAppointments = async () => {
    if (!doctorId) return;

    setLoading(true);

    const params = new URLSearchParams();
    params.append("doctorId", doctorId);

    if (patientName) params.append("patientName", patientName);
    if (patientEmail) params.append("patientEmail", patientEmail);
    if (gender && gender !== "all") params.append("gender", gender);
    if (city) params.append("city", city);
    if (age) params.append("age", age);

    // NEW FILTERS
    if (startDate) params.append("startDate", startDate);
    if (startTime) params.append("startTime", startTime);
    if (endDate) params.append("endDate", endDate);
    if (endTime) params.append("endTime", endTime);

    if (paymentMethod && paymentMethod !== "all") params.append("paymentMethod", paymentMethod);

    if (status && status !== "all") params.append("status", status);

    const res = await fetch(
      `/api/doctors/${doctorId}/appointments?${params.toString()}`
    );
    const data = await res.json();

    if (res.ok && Array.isArray(data)) {
      setAppointments(data);
    } else {
      console.error("Failed to fetch appointments", data?.error || data);
      setAppointments([]);
    }

    setLoading(false);
  };

  useEffect(() => {
    if (doctorId) {
      fetchAppointments();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doctorId]);

  // Setup Socket.IO connection for real-time appointment requests
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    // Clean up existing connection if any
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }

    async function initSocket() {
      try {
        const res = await fetch('/api/socket/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!data?.token || cancelled) return;

        const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000';
        const socket = io(socketUrl, {
          path: '/socket.io',
          auth: {
            token: data.token,
          },
          transports: ['websocket', 'polling'],
          reconnection: true,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 5000,
          reconnectionAttempts: 5,
          timeout: 20000,
        });

        if (cancelled) {
          socket.disconnect();
          return;
        }

        socketRef.current = socket;

        socket.on('connect', () => {
          setSocketConnected(true);
        });

        socket.on('notification_connected', () => {
          // Notification connection confirmed
        });

        // Listen for new appointment requests
        socket.on('new_appointment_request', (eventData: { appointment: DoctorAppointment }) => {
          setAppointments((prev) => {
            const exists = prev.some((apt) => apt.id === eventData.appointment.id);
            if (exists) {
              return prev.map((apt) =>
                apt.id === eventData.appointment.id ? eventData.appointment : apt
              );
            }
            return [eventData.appointment, ...prev];
          });

          if (doctorId) {
            fetchAppointments();
          }
        });

        socket.on('disconnect', () => {
          setSocketConnected(false);
        });

        socket.on('connect_error', () => {
          setSocketConnected(false);
        });
      } catch (err) {
        console.error('Failed to initialize doctor appointments socket', err);
      }
    }

    initSocket();

    return () => {
      cancelled = true;
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, [userId, doctorId]);

  return (
    <div className="min-h-screen p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" asChild className="gap-1.5">
          <Link href="/doctor">
            <ArrowLeft className="w-4 h-4" /> Back to Dashboard
          </Link>
        </Button>
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <div>
            <h1 className="text-2xl leading-tight text-foreground sm:text-3xl">Your Appointments</h1>
            <p className="text-sm text-muted-foreground">Every booking with you, filtered by date, status or patient.</p>
          </div>
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${socketConnected ? 'bg-success' : 'bg-danger'}`}></div>
            <span className="text-sm text-muted-foreground">
              {socketConnected ? 'Live' : 'Offline'}
            </span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <Card className="border">
        <CardHeader>
          <CardTitle>Filter Appointments</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            <Input aria-label="Patient Name"
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              placeholder="Patient Name"
            />
            <Input aria-label="Patient Email"
              value={patientEmail}
              onChange={(e) => setPatientEmail(e.target.value)}
              placeholder="Patient Email"
            />
            <Select value={gender} onValueChange={setGender}>
              <SelectTrigger aria-label="Gender">
                <SelectValue placeholder="Gender" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Genders</SelectItem>
                <SelectItem value="MALE">Male</SelectItem>
                <SelectItem value="FEMALE">Female</SelectItem>
                <SelectItem value="BINARY">Other</SelectItem>
              </SelectContent>
            </Select>
            <Input aria-label="City"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City"
            />
            <Input aria-label="Age"
              type="number"
              value={age}
              onChange={(e) => setAge(e.target.value)}
              placeholder="Age"
            />
            <Input aria-label="Start Date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              placeholder="Start Date"
            />
            <Input aria-label="Start Time"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              placeholder="Start Time"
            />
            <Input aria-label="End Date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              placeholder="End Date"
            />
            <Input aria-label="End Time"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              placeholder="End Time"
            />
            <Select value={paymentMethod} onValueChange={setPaymentMethod}>
              <SelectTrigger aria-label="Payment Method">
                <SelectValue placeholder="Payment Method" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Payment Methods</SelectItem>
                <SelectItem value="CASH">Cash</SelectItem>
                <SelectItem value="CARD">Card</SelectItem>
                <SelectItem value="UPI">UPI</SelectItem>
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger aria-label="All Status">
                <SelectValue placeholder="All Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="PENDING">Pending</SelectItem>
                <SelectItem value="CONFIRMED">Confirmed</SelectItem>
                <SelectItem value="COMPLETED">Completed</SelectItem>
                <SelectItem value="CANCELLED">Cancelled</SelectItem>
                <SelectItem value="EXPIRED">Expired</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={fetchAppointments} className="w-full">
              Search
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Appointments */}
      {loading && (
        <div className="space-y-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      )}

      {!loading && (
        <div className="flex flex-col gap-4">
          {appointments.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <p>No appointments found</p>
            </div>
          ) : (
            appointments.map((a) => (
              <AppointmentCard
                appointment={a}
                key={a.id}
                onStatusUpdate={fetchAppointments}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}
