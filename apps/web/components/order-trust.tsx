'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { formatDate, type OrderStatus } from '@/lib/orders';
import {
  DISPUTE_STATUS_LABELS,
  ratingStars,
  type Dispute,
  type Review
} from '@/lib/trust';
import { Alert } from '@/components/ui';

interface OrderTrustProps {
  orderId: string;
  orderStatus: OrderStatus;
  userId: string;
}

function EvidenceForm({ disputeId, onAdded }: { disputeId: string; onAdded: () => Promise<void> }) {
  const [filePath, setFilePath] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!filePath.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/disputes/${disputeId}/evidence`, {
        method: 'POST',
        body: { file_path: filePath.trim(), note: note.trim() || undefined }
      });
      setFilePath('');
      setNote('');
      await onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evidence could not be added.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="mt-3 rounded-lg border border-dashed border-slate-300 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p className="text-xs font-semibold text-slate-700">Add evidence</p>
      <input
        type="text"
        value={filePath}
        onChange={(event) => setFilePath(event.target.value)}
        placeholder="File path (e.g. evidence/messages.txt)"
        className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
      />
      <textarea
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Note (optional)"
        rows={2}
        className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
      />
      {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}
      <button
        type="submit"
        disabled={busy || !filePath.trim()}
        className="mt-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-brand-400 hover:text-brand-600 disabled:opacity-60"
      >
        Add evidence
      </button>
    </form>
  );
}

export function OrderTrust({ orderId, orderStatus, userId }: OrderTrustProps) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    try {
      const [reviewData, disputeData] = await Promise.all([
        apiFetch<{ items: Review[] }>(`/orders/${orderId}/reviews`),
        apiFetch<{ items: Dispute[] }>(`/orders/${orderId}/disputes`)
      ]);
      setReviews(reviewData.items);
      setDisputes(disputeData.items);
      setError(null);
    } catch {
      setError('Reviews and disputes could not be loaded.');
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitReview = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/orders/${orderId}/reviews`, {
        method: 'POST',
        body: { rating, comment: comment.trim() || undefined }
      });
      setComment('');
      setNotice('Your review was published.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your review could not be published.');
    } finally {
      setBusy(false);
    }
  };

  const openDispute = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/orders/${orderId}/disputes`, {
        method: 'POST',
        body: { reason: reason.trim() }
      });
      setReason('');
      setNotice('The dispute was opened. The other party has been notified.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The dispute could not be opened.');
    } finally {
      setBusy(false);
    }
  };

  const hasOwnReview = reviews.some((review) => review.author_id === userId);
  const hasActiveDispute = disputes.some((dispute) =>
    ['open', 'under_review'].includes(dispute.status)
  );
  const canReview = orderStatus === 'completed' && !hasOwnReview;
  const canDispute =
    (orderStatus === 'in_progress' || orderStatus === 'delivered') && !hasActiveDispute;

  return (
    <div className="mt-10 space-y-10">
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}

      <section>
        <h2 className="font-display text-lg font-semibold text-slate-900">Reviews</h2>
        {reviews.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No reviews yet for this order.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {reviews.map((review) => (
              <li
                key={review.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-card"
              >
                <p className="text-sm font-semibold text-amber-500">{ratingStars(review.rating)}</p>
                {review.comment ? (
                  <p className="mt-1 text-sm text-slate-600">{review.comment}</p>
                ) : null}
                <p className="mt-1 text-xs text-slate-500">{formatDate(review.created_at)}</p>
              </li>
            ))}
          </ul>
        )}

        {canReview ? (
          <form
            className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submitReview();
            }}
          >
            <p className="text-sm font-semibold text-slate-900">Review this order</p>
            <label className="mt-3 block text-xs font-medium text-slate-600" htmlFor="review-rating">
              Rating
            </label>
            <select
              id="review-rating"
              value={rating}
              onChange={(event) => setRating(Number(event.target.value))}
              className="mt-1 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
            >
              {[5, 4, 3, 2, 1].map((value) => (
                <option key={value} value={value}>
                  {value} star{value === 1 ? '' : 's'}
                </option>
              ))}
            </select>
            <textarea
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="Share your experience (optional, max 2000 characters)"
              rows={3}
              maxLength={2000}
              className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="mt-3 rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
            >
              Publish review
            </button>
          </form>
        ) : null}
      </section>

      <section>
        <h2 className="font-display text-lg font-semibold text-slate-900">Disputes</h2>
        {disputes.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No disputes for this order.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {disputes.map((dispute) => (
              <li
                key={dispute.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-card"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">
                    {DISPUTE_STATUS_LABELS[dispute.status]}
                  </p>
                  <p className="text-xs text-slate-500">{formatDate(dispute.created_at)}</p>
                </div>
                <p className="mt-1 text-sm text-slate-600">{dispute.reason}</p>
                {dispute.resolution ? (
                  <p className="mt-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                    Resolution: {dispute.resolution}
                  </p>
                ) : null}
                {dispute.evidence.length > 0 ? (
                  <ul className="mt-2 space-y-1">
                    {dispute.evidence.map((item) => (
                      <li key={item.id} className="text-xs text-slate-500">
                        {item.file_path}
                        {item.note ? ` — ${item.note}` : ''}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {['open', 'under_review'].includes(dispute.status) ? (
                  <EvidenceForm disputeId={dispute.id} onAdded={load} />
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {canDispute ? (
          <form
            className="mt-4 rounded-xl border border-dashed border-red-200 bg-white p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void openDispute();
            }}
          >
            <p className="text-sm font-semibold text-slate-900">Open a dispute</p>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Describe the problem (10–5000 characters)"
              rows={3}
              minLength={10}
              maxLength={5000}
              className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || reason.trim().length < 10}
              className="mt-3 rounded-lg border border-red-200 px-5 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
            >
              Open dispute
            </button>
          </form>
        ) : null}
      </section>
    </div>
  );
}
