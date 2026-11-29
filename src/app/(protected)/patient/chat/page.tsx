
'use client';

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useUserStore } from "@/store/userStore";
import { Button } from "@/components/ui/button";
import { MessageCircle, AlertCircle, Stethoscope } from "lucide-react";
import LoadingSpinner from "@/components/general/LoadingSpinner";
import EmptyState from "@/components/general/EmptyState";
import PageHeader from "@/components/general/PageHeader";
import ConversationList from "@/components/general/ConversationList";
import { doctorDisplayName } from "@/lib/utils";

interface ChatListItem {
    id: string;
    doctorName: string;
    patientName: string;
    lastMessage: string | null;
    lastMessageAt: string;
}

export default function ChatPage() {
    const router = useRouter();
    const { user, isLoading } = useUserStore();
    const [chats, setChats] = useState<ChatListItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const fetchChats = async () => {
            if (!user?.id) {
                setLoading(false);
                return;
            }

            try {
                setLoading(true);
                const res = await fetch(
                    `/api/doctorpatientrelations?userId=${user.id}&role=${user.role}`
                );

                if (!res.ok) {
                    const errData = await res.json().catch(() => ({}));
                    throw new Error(errData?.error || "Failed to load chats");
                }

                const data = await res.json();
                setChats(data?.relations || []);
            } catch (err: unknown) {
                const errorMessage = err instanceof Error ? err.message : "Unable to load chats";
                setError(errorMessage);
            } finally {
                setLoading(false);
            }
        };

        fetchChats();
    }, [user?.id, user?.role]);

    if (isLoading) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <LoadingSpinner label="Loading your conversations" />
            </div>
        );
    }

    if (!user?.id || user.role !== "PATIENT") {
        return (
            <div role="alert" className="mx-auto flex max-w-2xl items-start gap-3 rounded-lg border border-danger-line bg-danger-soft p-4 text-sm text-danger">
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>Please log in as a patient to view your chats.</p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <PageHeader title="Messages" description="Conversations with doctors you have booked. Replies arrive here in real time." />

            {loading ? (
                <div className="flex items-center justify-center py-12">
                    <LoadingSpinner label="Loading your conversations" />
                </div>
            ) : error ? (
                <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger-line bg-danger-soft p-4 text-sm text-danger">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <p>{error}</p>
                </div>
            ) : chats.length === 0 ? (
                <EmptyState
                    icon={MessageCircle}
                    title="No conversations yet"
                    description="Open a doctor's profile or one of your appointments and choose Start Chat to message them."
                    actionLabel="Find Doctors"
                    onAction={() => router.push("/patient/findDoctors")}
                />
            ) : (
                <ConversationList
                    items={chats.map((chat) => ({
                        id: chat.id,
                        href: `/patient/chat/${chat.id}`,
                        name: doctorDisplayName(chat.doctorName),
                        lastMessage: chat.lastMessage,
                        lastMessageAt: chat.lastMessageAt,
                    }))}
                />
            )}
        </div>
    );
}
