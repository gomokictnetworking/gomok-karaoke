"use client";

import { useState } from "react";
import Link from "next/link";
import type { CustomerDTO, CustomerFeedbackDTO, FeedbackCategory, SubmitFeedbackPayload } from "@gomok/shared";
import AccountShell from "@/components/customer/AccountShell";
import {
  Card,
  ErrorBox,
  FieldError,
  Notice,
  Pill,
  SectionTitle,
  SkeletonList,
  Switch,
  cardClass,
  focusRing,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "@/components/customer/ui";
import { IconStar } from "@/components/customer/icons";
import { api } from "@/lib/api";
import { errorMessage, formatDate, useApiData } from "@/lib/customerApi";

export default function FeedbackPage() {
  return (
    <AccountShell title="Feedback" requireSignIn={false}>
      {(customer) => <Feedback customer={customer} />}
    </AccountShell>
  );
}

const CATEGORIES: { value: FeedbackCategory; label: string }[] = [
  { value: "OVERALL", label: "Overall" },
  { value: "KARAOKE", label: "Karaoke" },
  { value: "SONG_QUALITY", label: "Song quality" },
  { value: "OPERATOR_SERVICE", label: "Host & service" },
  { value: "MENU", label: "Food & drinks" },
];
const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label]));
const STATUS_LABEL: Record<string, string> = {
  NEW: "Received",
  REVIEWED: "Reviewed",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
  DISMISSED: "Closed",
};

function Feedback({ customer }: { customer: CustomerDTO | null }) {
  const mine = useApiData<{ feedback: CustomerFeedbackDTO[] }>(customer ? "/api/customer/feedback/mine" : null);
  const [category, setCategory] = useState<FeedbackCategory>("OVERALL");
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [wantsFollowup, setWantsFollowup] = useState(false);
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (rating === null && !comment.trim()) {
      setError("Give a rating or write a comment.");
      return;
    }
    if (wantsFollowup && !customer && !contact.trim()) {
      setError("Add a phone number or email so the venue can reach you.");
      return;
    }
    setBusy(true);
    setError(null);
    const payload: SubmitFeedbackPayload = {
      category,
      rating,
      comment: comment.trim() || null,
      isPrivateComplaint: isPrivate,
      wantsFollowup,
    };
    if (wantsFollowup && contact.trim()) {
      if (contact.includes("@")) payload.contactEmail = contact.trim();
      else payload.contactPhone = contact.trim();
    }
    try {
      await api.post("/api/customer/feedback", payload);
      setSent(true);
      setRating(null);
      setComment("");
      setIsPrivate(false);
      setWantsFollowup(false);
      setContact("");
      if (customer) mine.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <form onSubmit={submit} className="space-y-5">
          <div>
            <span className={labelClass} id="fb-cat">
              About
            </span>
            <div role="radiogroup" aria-labelledby="fb-cat" className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={category === c.value}
                  onClick={() => setCategory(c.value)}
                  className={`rounded-full border px-3.5 py-2 text-sm transition-colors duration-150 ${focusRing} ${
                    category === c.value
                      ? "border-(--color-gold-500)/40 bg-(--color-gold-500)/10 text-(--color-gold-400)"
                      : "border-white/10 text-white/55 hover:border-white/20 hover:text-white"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className={labelClass} id="fb-rating">
              Rating
            </span>
            <div role="radiogroup" aria-labelledby="fb-rating" className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={`${n} star${n === 1 ? "" : "s"}`}
                  onClick={() => setRating(rating === n ? null : n)}
                  className={`flex h-12 w-12 items-center justify-center rounded-xl transition duration-150 active:scale-90 ${focusRing} ${
                    rating !== null && n <= rating ? "text-(--color-gold-400)" : "text-white/20 hover:text-white/40"
                  }`}
                >
                  <IconStar className={`h-7 w-7 ${rating !== null && n <= rating ? "fill-current" : ""}`} />
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="fb-comment" className={labelClass}>
              Comments
            </label>
            <textarea
              id="fb-comment"
              rows={4}
              maxLength={2000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Tell us what you loved, or what we could do better"
              className={`${inputClass} resize-none`}
            />
          </div>

          <div className="divide-y divide-white/[0.06] border-y border-white/[0.06]">
            <Switch
              checked={isPrivate}
              onChange={setIsPrivate}
              label="Private complaint"
              description="Only venue management will see this"
            />
            <Switch checked={wantsFollowup} onChange={setWantsFollowup} label="I'd like someone to follow up" />
          </div>

          {wantsFollowup && (
            <div>
              <label htmlFor="fb-contact" className={labelClass}>
                Phone or email {customer && <span className="normal-case tracking-normal text-white/25">(optional - we have your details)</span>}
              </label>
              <input id="fb-contact" value={contact} onChange={(e) => setContact(e.target.value)} maxLength={200} className={inputClass} />
            </div>
          )}

          {error && <FieldError>{error}</FieldError>}
          {sent && <Notice>Thank you - your feedback has been sent to the venue.</Notice>}
          <button type="submit" disabled={busy} className={`${primaryButtonClass} w-full`}>
            {busy ? "Sending…" : "Send feedback"}
          </button>
        </form>
      </Card>

      {customer ? (
        <section>
          <SectionTitle>Your past feedback</SectionTitle>
          {mine.error && !mine.data ? (
            <ErrorBox message={mine.error} onRetry={mine.reload} />
          ) : !mine.data ? (
            <SkeletonList rows={2} label="Loading your feedback" />
          ) : mine.data.feedback.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-white/40">
              You haven&apos;t sent any feedback yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {mine.data.feedback.map((f) => (
                <li key={f.id} className={`${cardClass} p-4`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-white">{CATEGORY_LABEL[f.category] ?? f.category}</span>
                    <Pill tone={f.status === "RESOLVED" ? "green" : "default"}>{STATUS_LABEL[f.status] ?? f.status}</Pill>
                  </div>
                  {f.rating !== null && (
                    <div className="mt-1 flex gap-0.5 text-(--color-gold-400)" aria-label={`${f.rating} out of 5`}>
                      {Array.from({ length: 5 }).map((_, i) => (
                        <IconStar key={i} className={`h-3.5 w-3.5 ${i < f.rating! ? "fill-current" : "opacity-25"}`} />
                      ))}
                    </div>
                  )}
                  {f.comment && <p className="mt-1.5 line-clamp-3 text-sm text-white/55">{f.comment}</p>}
                  <p className="mt-1.5 text-xs text-white/30">{formatDate(f.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <p className="text-center text-sm text-white/40">
          <Link href="/account?next=/account/feedback" className="text-(--color-gold-400) underline underline-offset-4">
            Sign in
          </Link>{" "}
          to track the status of your feedback.
        </p>
      )}
    </div>
  );
}
