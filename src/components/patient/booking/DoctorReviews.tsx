"use client";

import { Info, Star, MessageCircle, Check } from "lucide-react";
import Avatar from "@/components/general/Avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface DoctorReviewsProps {
  doctorName: string;
  canReview: boolean;
  ratedOnce: boolean;
  newRating: number;
  setNewRating: (value: number) => void;
  submittingRating: boolean;
  onSubmitRating: () => void;
  newComment: string;
  setNewComment: (value: string) => void;
  submittingComment: boolean;
  onSubmitComment: () => void;
  comments: Array<any>;
}

/** The rating form and the list of patient reviews on a doctor's profile. */
export default function DoctorReviews(props: DoctorReviewsProps) {
  const {
    doctorName,
    canReview,
    ratedOnce,
    newRating,
    setNewRating,
    submittingRating,
    onSubmitRating,
    newComment,
    setNewComment,
    submittingComment,
    onSubmitComment,
    comments,
  } = props;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Leave a Rating & Review</CardTitle>
          <CardDescription>Reviews help other patients choose. Keep it about the consultation.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {!canReview && (
            <div className="flex items-start gap-3 rounded-lg border bg-muted p-4 text-sm text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>
                You can rate {doctorName} after you have attended and completed an appointment with them.
              </p>
            </div>
          )}

          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <fieldset disabled={!canReview || ratedOnce}>
              <legend className="mb-2 text-sm font-medium text-foreground">Your Rating</legend>
              <StarInput value={newRating} onChange={setNewRating} disabled={!canReview || ratedOnce} />
              <p className="mt-1 text-xs text-muted-foreground">{newRating} out of 5 stars</p>
            </fieldset>
            <Button
              onClick={onSubmitRating}
              disabled={!canReview || ratedOnce || submittingRating}
              variant={ratedOnce ? "outline" : "default"}
            >
              {!canReview ? (
                "Requires Completed Appointment"
              ) : ratedOnce ? (
                <>
                  <Check aria-hidden="true" /> Rated
                </>
              ) : submittingRating ? (
                "Submitting..."
              ) : (
                "Submit Rating"
              )}
            </Button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="comment">Your Review</Label>
            <Textarea
              id="comment"
              disabled={!canReview}
              rows={4}
              className="resize-none"
              placeholder={
                canReview
                  ? "How was the consultation? Was the doctor on time, and did they explain things clearly?"
                  : "You can write a review after completing your appointment with this doctor."
              }
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
            />
            <div className="flex items-center justify-between pt-1">
              <p className="text-xs tabular-nums text-muted-foreground">{newComment.length} characters</p>
              <Button onClick={onSubmitComment} disabled={!canReview || submittingComment || !newComment.trim()}>
                {submittingComment ? "Posting..." : "Post Review"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle className="text-lg">Patient Reviews</CardTitle>
          <span className="text-sm tabular-nums text-muted-foreground">
            {comments.length} {comments.length === 1 ? "review" : "reviews"}
          </span>
        </CardHeader>
        <CardContent>
          {comments.length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center">
              <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-muted">
                <MessageCircle className="size-6 text-muted-foreground" aria-hidden="true" />
              </span>
              <p className="font-medium text-foreground">No reviews yet</p>
              <p className="mt-1 text-sm text-muted-foreground">Patients who complete a visit can review it here.</p>
            </div>
          ) : (
            <ul className="divide-y">
              {comments.map((c) => (
                <CommentItem key={c.id} comment={c} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function StarInput({ value, onChange, disabled }: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div className="-ml-1.5 flex items-center">
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          onClick={() => !disabled && onChange(i)}
          className={`flex size-10 items-center justify-center rounded-md transition-colors ${
            disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-muted"
          }`}
          disabled={disabled}
          aria-label={`Rate ${i} star${i === 1 ? "" : "s"}`}
          aria-pressed={i <= value}
        >
          <Star className={`size-6 ${i <= value ? "fill-clay text-clay" : "text-muted-foreground"}`} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

function CommentItem({ comment }: { comment: any }) {
  const date = new Date(comment.createdAt);
  const formattedDate = date.toLocaleDateString("en-IN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  return (
    <li className="flex gap-3 py-4 first:pt-0 last:pb-0">
      <Avatar src={comment.user?.profileImageUrl} name={comment.user?.name || "User"} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-medium text-foreground">{comment.user?.name || "Anonymous User"}</span>
          <span className="text-muted-foreground"> · {formattedDate}</span>
        </p>
        <p className="mt-1 text-sm leading-relaxed text-foreground">{comment.text}</p>
      </div>
    </li>
  );
}

export function StarRow({ value }: { value: number }) {
  const full = Math.floor(value);
  const half = value - full >= 0.5;
  return (
    <span className="flex items-center gap-0.5" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={`size-4 ${i <= full || (half && i === full + 1) ? "fill-clay text-clay" : "text-muted-foreground/60"}`}
        />
      ))}
    </span>
  );
}
