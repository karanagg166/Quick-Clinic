"use client";

import React from "react";

interface Props {
  email: string;
  loading: boolean;
  setLoading: (v: boolean) => void;
  setMessage: (v: string) => void;
  sendOtpUrl: string;
}

export function SendOtpForm({
  email,
  loading,
  setLoading,
  setMessage,
  sendOtpUrl,
}: Props) {
  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();

    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(sendOtpUrl, {
        method: "POST",
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to send OTP");
      }

      if (data?.otp) {
        setMessage(`OTP (dev mode): ${data.otp}`);
      } else {
        setMessage("OTP sent successfully.");
      }
    } catch (error: any) {
      setMessage(error.message || "Error sending OTP.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSendOtp} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-foreground mb-1">
          Email address
        </label>
        <div className="w-full rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground">
          {email || ""}
        </div>
      </div>

      <button
        type="submit"
        disabled={loading || !email}
        className="w-full rounded-md bg-primary py-2 text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {loading ? "Sending OTP..." : "Send OTP"}
      </button>
    </form>
  );
}

export default SendOtpForm;
