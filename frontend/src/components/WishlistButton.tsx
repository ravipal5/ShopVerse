import { useWishlist } from "../context/WishlistContext";
import type { Product } from "../services/productService";
import Icon from "./Icon";

export default function WishlistButton({ product, onSaveStart }: { product: Product; onSaveStart?: () => () => void }) {
  const { ids, loading, busy, toggle } = useWishlist();
  const saved = ids.has(product.id);
  const action = saved ? "Remove from wishlist" : "Add to wishlist";
  return (
    <button type="button" aria-label={`${action}: ${product.name}`} title={action}
      aria-pressed={saved} disabled={loading || busy} onClick={async () => {
        const onSaved = saved ? undefined : onSaveStart?.();
        if (await toggle(product.id)) onSaved?.();
      }}
      className={`grid size-11 shrink-0 place-items-center rounded-full border bg-white/95 shadow-sm hover:bg-rose-50 disabled:opacity-60 ${saved ? "border-rose-300 text-rose-700" : "border-slate-200 text-slate-700"}`}>
      <Icon name="heart" className={`size-5 ${saved ? "fill-current" : ""}`} />
    </button>
  );
}
