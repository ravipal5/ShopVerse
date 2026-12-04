import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getProductDetailData, saveProductReview, type ProductReview, type ProductReviewFeed } from "../services/productService";
import Icon from "./Icon";

const stars = [1, 2, 3, 4, 5];
type ReviewDraft = { rating: number; comment: string };

export default function ProductReviews({ productId }: { productId: number }) {
  const { user, isLoading } = useAuth();
  return <ReviewSection key={`${productId}:${user?.id ?? "guest"}`} productId={productId}
    signedIn={!!user} isLoading={isLoading} />;
}

function ReviewSection({ productId, signedIn, isLoading }: { productId: number; signedIn: boolean; isLoading: boolean }) {
  const location = useLocation();
  const [feed, setFeed] = useState<ProductReviewFeed>();
  const [draft, setDraft] = useState<ReviewDraft>();
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const openButton = useRef<HTMLButtonElement>(null);
  const ownReview = signedIn ? feed?.ownReview : null;
  const visible = feed?.reviews ?? [];
  const list = ownReview && !visible.some((review) => review.id === ownReview.id)
    ? [ownReview, ...visible] : visible;

  useEffect(() => {
    if (isLoading) return;
    const controller = new AbortController();
    getProductDetailData<ProductReviewFeed>(productId, "reviews", controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setFeed(result);
        setLoadError(false);
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [productId, revision, isLoading]);

  function start(review?: ProductReview) {
    setMessage("");
    setDraft({ rating: review?.rating ?? 0, comment: review?.comment ?? "" });
  }

  function closeEditor() {
    setDraft(undefined);
    requestAnimationFrame(() => openButton.current?.focus());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft?.rating || !draft.comment.trim() || submitting) return;
    setSubmitting(true);
    setMessage("");
    try {
      const saved = await saveProductReview(productId, draft.rating, draft.comment.trim());
      setFeed((current) => {
        if (!current) return current;
        const total = current.total + (current.ownReview ? 0 : 1);
        const average = ((current.average ?? 0) * current.total - (current.ownReview?.rating ?? 0) + saved.rating) / total;
        return { ...current, total, average, ownReview: saved,
          reviews: [saved, ...current.reviews.filter((item) => item.id !== saved.id)].slice(0, 20) };
      });
      setRevision((value) => value + 1);
      closeEditor();
      setMessage(ownReview ? "Your review was updated." : "Your review was posted.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save your review.");
    } finally {
      setSubmitting(false);
    }
  }

  const editor = draft && <form onSubmit={submit} className="mt-3 max-w-xl rounded-xl border border-[#dce6dd] bg-[#f7faf6] p-4">
    <h3 className="font-semibold text-[#193e32]">{ownReview ? "Edit your review" : "Write a review"}</h3>
    <fieldset disabled={submitting} className="mt-3">
      <legend className="text-sm font-medium">Rating</legend>
      <div className="flex flex-wrap items-center gap-1">
        {stars.map((value) => <label key={value} title={`${value} ${value === 1 ? "star" : "stars"}`} className="relative cursor-pointer">
          <input type="radio" name="review-rating" value={value} checked={draft.rating === value} required
            autoFocus={value === (draft.rating || 1)}
            aria-label={`${value} ${value === 1 ? "star" : "stars"}`}
            onChange={() => setDraft({ ...draft, rating: value })} className="peer sr-only" />
          <span aria-hidden="true"
            className="grid size-11 place-items-center rounded-lg text-3xl leading-none text-amber-800 hover:bg-amber-100 peer-focus-visible:ring-2 peer-focus-visible:ring-[#255649]">
            {value <= draft.rating ? "★" : "☆"}
          </span>
        </label>)}
        {draft.rating > 0 && <span className="ml-1 text-sm text-slate-600">{draft.rating} of 5</span>}
      </div>
      <label className="mt-2 block text-sm font-medium">Your review
        <textarea required maxLength={1000} rows={3} value={draft.comment}
          onChange={(event) => setDraft({ ...draft, comment: event.target.value })}
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-3" />
      </label>
    </fieldset>
    <div className="mt-3 flex gap-2">
      <button type="submit" disabled={submitting || !draft.rating || !draft.comment.trim()}
        className="min-h-11 rounded-lg bg-[#17463a] px-4 text-sm font-semibold text-white disabled:opacity-50">
        {submitting ? "Saving…" : ownReview ? "Save changes" : "Post review"}
      </button>
      <button type="button" disabled={submitting} onClick={() => { setMessage(""); closeEditor(); }}
        className="min-h-11 rounded-lg px-3 text-sm font-semibold text-[#17463a] hover:bg-[#e8f1e8]">Cancel</button>
    </div>
  </form>;

  return (
    <section aria-labelledby="review-heading" className="mt-10 border-t border-slate-200 pt-6">
      <h2 id="review-heading" className="text-xl font-semibold">Customer reviews</h2>
      {loadError && !feed ? <p role="alert" className="mt-2 text-slate-600">Reviews could not be loaded.</p>
        : !feed ? <p role="status" className="mt-2 text-slate-600">Loading reviews…</p>
          : <>
            <p className="mt-2 text-sm text-slate-600">{feed.total
              ? `★ ${feed.average?.toFixed(1)} out of 5 from ${feed.total} ${feed.total === 1 ? "review" : "reviews"}`
              : "No customer reviews yet."}</p>
            {feed.total > feed.reviews.length && (
              <p className="mt-1 text-sm text-slate-600">Showing the {feed.reviews.length} most recent reviews.</p>
            )}
            <ul className="mt-4 divide-y divide-slate-200">
              {list.map((review) => (
                <li key={review.id} className="py-3">
                  <div className="flex min-h-8 flex-wrap items-center gap-x-3 text-sm">
                    <span className="font-semibold">{review.name}</span>
                    <span role="img" aria-label={`${review.rating} out of 5 stars`} className="tracking-wide text-amber-800">
                      {"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}
                    </span>
                    <time dateTime={review.updatedAt} className="text-slate-600">{new Date(review.updatedAt).toLocaleDateString("en-IN")}</time>
                    {feed.canReview && ownReview?.id === review.id && !draft && <button ref={openButton}
                      type="button" aria-label="Edit your review" title="Edit your review" onClick={() => start(review)}
                      className="ml-auto grid size-11 place-items-center rounded-full border border-[#d7e4da] text-[#17463a] hover:bg-[#e8f1e8]">
                      <Icon name="edit" className="size-4" />
                    </button>}
                  </div>
                  {draft && ownReview?.id === review.id ? editor
                    : <p className="mt-1 whitespace-pre-wrap break-words text-slate-700">{review.comment}</p>}
                </li>
              ))}
            </ul>
            {signedIn && feed.canReview ? (!ownReview && (draft ? editor
              : <button ref={openButton} type="button" onClick={() => start()}
                className="mt-3 min-h-11 rounded-lg border border-[#d7e4da] px-3 text-sm font-semibold text-[#17463a] hover:bg-[#e8f1e8]">
                Write a review
              </button>)) : !signedIn ? (
              <Link to="/login" state={{ from: location }} className="mt-3 inline-block text-sm text-blue-800 underline">
                Sign in to review a product you ordered
              </Link>
            ) : <p className="mt-3 text-sm text-slate-600">You can write a review after ordering this product.</p>}
            {message && <p role="status" className="mt-3 text-sm text-[#17463a]">{message}</p>}
          </>}
    </section>
  );
}
