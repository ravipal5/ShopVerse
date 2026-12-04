export default function ShopVerseLogo({ className = "size-9" }: { className?: string }) {
  return <img src="/shopverse-mark.png" alt="" width="40" height="40"
    className={`shrink-0 object-contain ${className}`} />;
}
