'use client';


import React from 'react';
import { useState } from 'react';
import PatientNavbar from '@/components/patient/navbar';
import PatientSidebar from '@/components/patient/sidebar';
import Footer from '@/components/general/Footer';
import { FloatingAgentWidget } from '@/components/ai-agent/FloatingAgentWidget';

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {

  const [isSidebarOpen, setSidebarOpen] = useState<boolean>(false);

  return (
    <div className="min-h-screen">
      <PatientSidebar isSidebarOpen={isSidebarOpen} setSidebarOpen={setSidebarOpen} />
      <PatientNavbar isSidebarOpen={isSidebarOpen} setSidebarOpen={setSidebarOpen} />
      <main id="main" className="min-h-screen bg-background pt-16">
        <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</div>
      </main>
      <Footer />
      <FloatingAgentWidget role="PATIENT" />
    </div>
  );
}