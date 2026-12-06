
'use client'
import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import BookTimeSlot from "@/components/patient/bookTimeSlot";
import { useUserStore } from "@/store/userStore";
import Avatar from "@/components/general/Avatar";
import type { Doctor } from "@/types/doctor";
import { AlertCircle, ArrowLeft, Mail, MessageCircle } from "lucide-react";
import { showToast } from "@/lib/toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import LoadingSpinner from "@/components/general/LoadingSpinner";
import DoctorReviews, { StarRow } from "@/components/patient/booking/DoctorReviews";
import { doctorDisplayName, formatRupees, humanizeEnum } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default function DoctorDetails() {
  const router = useRouter();
  const params = useParams();
  const doctorId = params.doctorId as string;
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [rating, setRating] = useState<{ average: number; count: number }>({ average: 0, count: 0 });
  const [comments, setComments] = useState<Array<any>>([]);
  const [newRating, setNewRating] = useState(5);
  const [ratedOnce, setRatedOnce] = useState(false);
  const [newComment, setNewComment] = useState("");
  const [canReview, setCanReview] = useState(false);
  const [submittingRating, setSubmittingRating] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingChat, setStartingChat] = useState(false);
  const { user } = useUserStore();

  useEffect(() => {
    const fetchDoctor = async () => {
      try {
        setLoading(true);
        const res = await fetch(`/api/doctors/${doctorId}`, { credentials: "include" });
        if (!res.ok) {
          throw new Error("Failed to fetch doctor details");
        }
        const data = await res.json();
        if (!data.doctor) {
          throw new Error("Doctor data is missing from response");
        }
        setDoctor(data.doctor);
        setRating(data.rating ?? { average: 0, count: 0 });
        setComments(Array.isArray(data.comments) ? data.comments : []);
        setCanReview(Boolean(data.canReview));
        if (data.userRating) {
          setNewRating(data.userRating);
          setRatedOnce(true);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "We could not load this doctor. Refresh the page to try again.");
      } finally {
        setLoading(false);
      }
    };

    if (doctorId) {
      fetchDoctor();
    }
  }, [doctorId]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <LoadingSpinner label="Loading doctor details" />
      </div>
    );
  }

  if (error || !doctor) {
    return (
      <div className="mx-auto max-w-xl py-12">
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger-line bg-danger-soft p-4 text-sm text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{error || "We could not find this doctor. They may no longer be taking appointments."}</p>
        </div>
        <Button onClick={() => router.back()} variant="outline" className="mt-4">
          Go Back
        </Button>
      </div>
    );
  }

  const startConversation = async () => {
    try {
      if (!user?.id) {
        showToast.warning("Please log in as a patient to start a chat.");
        return;
      }

      if (!doctor?.userId) {
        showToast.warning("Doctor details are incomplete. Please try again.");
        return;
      }

      setStartingChat(true);

      const res = await fetch("/api/doctorpatientrelations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          doctorsUserId: doctor.userId,
          patientsUserId: user.id,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || "Failed to start conversation");
      }

      const data = await res.json();
      const relationId = data?.relation?.id;

      if (!relationId) {
        throw new Error("Missing relation id from server");
      }

      router.push(`/patient/chat/${relationId}`);
    } catch (err: any) {
      showToast.error(err?.message || "Could not start conversation. Please try again.");
    } finally {
      setStartingChat(false);
    }
  };

  const handleSubmitRating = async () => {
    if (!doctorId || ratedOnce) return;
    setSubmittingRating(true);
    try {
      const ratingRes = await fetch(`/api/doctors/${doctorId}/rating`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: newRating }),
      });
      const ratingData = await ratingRes.json();
      if (!ratingRes.ok) throw new Error(ratingData?.message || "Failed to submit rating");
      setRating(ratingData.rating ?? { average: 0, count: 0 });
      setRatedOnce(true);
    } catch (err: any) {
      showToast.error(err?.message || "Could not submit rating");
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleSubmitComment = async () => {
    if (!doctorId || !newComment.trim()) return;
    setSubmittingComment(true);
    try {
      const commentRes = await fetch(`/api/doctors/${doctorId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: newComment }),
      });
      const commentData = await commentRes.json();
      if (!commentRes.ok) throw new Error(commentData?.message || "Failed to submit comment");

      if (commentData.comment) {
        setComments((prev) => [commentData.comment, ...prev]);
      }
      setNewComment("");
    } catch (err: any) {
      showToast.error(err?.message || "Could not submit comment");
    } finally {
      setSubmittingComment(false);
    }
  };

  const name = doctorDisplayName(doctor.name);
  const facts: Array<[string, string]> = [
    ["Experience", doctor.experience != null ? `${doctor.experience} years` : ""],
    ["Consultation fee", formatRupees(doctor.fees)],
    ["Clinic", [doctor.city, doctor.state].filter(Boolean).join(", ")],
    ["Gender", doctor.gender ? doctor.gender.charAt(0) + doctor.gender.slice(1).toLowerCase() : ""],
  ];

  return (
    <div className="space-y-6">
      <Button onClick={() => router.back()} variant="ghost" size="sm" className="-ml-3">
        <ArrowLeft aria-hidden="true" /> Back to Search
      </Button>

      <div className="grid gap-6 lg:grid-cols-[1fr_400px] lg:items-start">
        <div className="space-y-6 lg:col-start-1">
          <Card>
            <CardContent className="space-y-6">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                <Avatar src={doctor.profileImageUrl} name={doctor.name || "Doctor"} size="xl" />
                <div className="min-w-0 flex-1">
                  <h1 className="text-2xl leading-tight text-foreground sm:text-3xl">{name}</h1>
                  <p className="mt-1 text-muted-foreground">{humanizeEnum(doctor.specialty)}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                    <StarRow value={rating.average} />
                    <span className="font-medium tabular-nums text-foreground">{rating.average.toFixed(1)}</span>
                    <span className="text-muted-foreground">
                      ({rating.count} {rating.count === 1 ? "review" : "reviews"})
                    </span>
                  </div>
                </div>
                <Button onClick={startConversation} disabled={startingChat} variant="outline">
                  <MessageCircle aria-hidden="true" />
                  {startingChat ? "Opening chat..." : "Start Chat"}
                </Button>
              </div>

              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t pt-5 text-sm sm:grid-cols-4">
                {facts
                  .filter(([, value]) => value)
                  .map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="mt-0.5 font-medium tabular-nums text-foreground">{value}</dd>
                    </div>
                  ))}
              </dl>
            </CardContent>
          </Card>

        </div>

        <Card className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start lg:sticky lg:top-24">
          <CardHeader>
            <CardTitle className="text-lg">Book an Appointment</CardTitle>
            <CardDescription>
              Pick a date, then an open time. {formatRupees(doctor.fees)} consultation fee.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <BookTimeSlot doctorId={doctorId} />
          </CardContent>
        </Card>

        <div className="space-y-6 lg:col-start-1">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">About {name}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              {doctor.doctorBio ? (
                <p className="max-w-prose leading-relaxed text-foreground">{doctor.doctorBio}</p>
              ) : (
                <p className="text-muted-foreground">This doctor has not added a bio yet.</p>
              )}

              {doctor.qualifications && doctor.qualifications.length > 0 && (
                <div className="border-t pt-5">
                  <h2 className="mb-3 font-sans text-sm font-semibold tracking-normal text-foreground">Qualifications</h2>
                  <ul className="flex flex-wrap gap-2">
                    {doctor.qualifications.map((qual) => (
                      <li key={qual}>
                        <Badge variant="outline">{qual}</Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {doctor.email && (
                <div className="flex items-center gap-2 border-t pt-5 text-sm">
                  <Mail className="size-4 text-muted-foreground" aria-hidden="true" />
                  <a href={`mailto:${doctor.email}`} className="break-all text-primary underline-offset-4 hover:underline">
                    {doctor.email}
                  </a>
                </div>
              )}
            </CardContent>
          </Card>

          <DoctorReviews
            doctorName={name}
            canReview={canReview}
            ratedOnce={ratedOnce}
            newRating={newRating}
            setNewRating={setNewRating}
            submittingRating={submittingRating}
            onSubmitRating={handleSubmitRating}
            newComment={newComment}
            setNewComment={setNewComment}
            submittingComment={submittingComment}
            onSubmitComment={handleSubmitComment}
            comments={comments}
          />
        </div>

      </div>
    </div>
  );
}
