import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getProductDetailData, saveProductReview, type ProductReviewFeed } from "../services/productService";

export default function ProductReviews({ productId }: { productId: number }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  const [feed, setFeed] = useState<ProductReviewFeed>();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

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
  }, [productId, revision, user?.id, isLoading]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!comment.trim() || submitting) return;
    setSubmitting(true);
    setMessage("");
    try {
      await saveProductReview(productId, rating, comment.trim());
      setRevision((value) => value + 1);
      setComment("");
      setMessage("Your review was saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save your review.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="review-heading" className="mt-10 border-t border-slate-200 pt-6">
      <h2 id="review-heading" className="text-xl font-semibold">Customer reviews</h2>
      {loadError ? <p role="alert" className="mt-2 text-slate-600">Reviews could not be loaded.</p>
        : !feed ? <p role="status" className="mt-2 text-slate-600">Loading reviews…</p>
          : <>
            <p className="mt-2 text-sm text-slate-600">{feed.total
              ? `★ ${feed.average?.toFixed(1)} out of 5 from ${feed.total} ${feed.total === 1 ? "review" : "reviews"}`
              : "No customer reviews yet."}</p>
            {feed.total > feed.reviews.length && (
              <p className="mt-1 text-sm text-slate-600">Showing the {feed.reviews.length} most recent reviews.</p>
            )}
            <ul className="mt-4 divide-y divide-slate-200">
              {feed.reviews.map((review) => (
                <li key={review.id} className="py-3">
                  <div className="flex flex-wrap gap-x-3 text-sm">
                    <span className="font-semibold">{review.name}</span>
                    <span className="text-amber-800">★ {review.rating} / 5</span>
                    <time dateTime={review.updatedAt} className="text-slate-600">{new Date(review.updatedAt).toLocaleDateString("en-IN")}</time>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-slate-700">{review.comment}</p>
                </li>
              ))}
            </ul>
            {user && feed.canReview ? (
              <form onSubmit={submit} className="mt-4 max-w-lg space-y-3">
                <h3 className="font-semibold">Write or update your review</h3>
                <label className="block text-sm font-medium">Rating
                  <select value={rating} onChange={(event) => setRating(Number(event.target.value))}
                    className="ml-2 min-h-11 rounded-lg border border-slate-300 px-2">
                    {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} / 5</option>)}
                  </select>
                </label>
                <label className="block text-sm font-medium">Your review
                  <textarea required maxLength={1000} rows={3} value={comment} onChange={(event) => setComment(event.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 p-2" />
                </label>
                <button type="submit" disabled={submitting} className="min-h-11 rounded-lg bg-blue-950 px-4 text-sm font-semibold text-white">
                  {submitting ? "Saving…" : "Save review"}
                </button>
                {message && <p role="status" className="text-sm">{message}</p>}
              </form>
            ) : !user ? (
              <Link to="/login" state={{ from: location }} className="mt-3 inline-block text-sm text-blue-800 underline">
                Sign in to review a product you ordered
              </Link>
            ) : <p className="mt-3 text-sm text-slate-600">You can write a review after ordering this product.</p>}
          </>}
    </section>
  );
}
