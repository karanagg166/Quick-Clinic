'use client'

import { use } from "react";
import ChatBar from "@/components/general/ChatBar";
import { useUserStore } from "@/store/userStore";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import LoadingSpinner from "@/components/general/LoadingSpinner";

export default function PatientChatPage({ params }: { params: Promise<{ relationId: string }> }) {
    const userId = useUserStore((state) => state.user?.id);
    const resolvedParams = use(params);
    const doctorPatientRelationId = resolvedParams.relationId;

    if (!userId) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <LoadingSpinner label="Opening conversation" />
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <Button asChild variant="ghost" size="sm" className="-ml-3">
                <Link href="/patient/chat">
                    <ArrowLeft aria-hidden="true" /> All conversations
                </Link>
            </Button>
            <Card className="overflow-hidden py-0">
                <CardContent className="p-0">
                    <ChatBar 
                        doctorPatientRelationId={doctorPatientRelationId} 
                        userId={userId} 
                    />
                </CardContent>
            </Card>
        </div>
    );
}