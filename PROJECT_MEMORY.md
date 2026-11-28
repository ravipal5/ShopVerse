# ShopVerse Project Memory

Last updated November 28, 2026.

## Final goal

Deliver **ShopVerse: An AI-Powered E-Commerce Platform for Personalized Product Recommendations** as an M.Tech project. Customers should be able to discover relevant in-stock products, buy them on desktop or mobile, and manage their accounts and orders. The dissertation and viva should explain the ranking method, data provenance, evaluation, and limitations. Working research title **Design and Evaluation of a Hybrid Personalized Recommendation Framework for an Inventory-Aware E-commerce Platform**.

## Implementation checkpoint

- **Stack.** React, TypeScript, Vite, and Tailwind CSS. Java 21, Spring Boot, Maven Wrapper, and PostgreSQL 17. Docker Compose exposes PostgreSQL on local port 5433. The API runs on 8080 and the storefront on 5173. See the [README](README.md) for setup and environment variables.
- **Catalog and storefront.** The development seed contains 183 products in 22 categories with 421 matching photo URLs from DummyJSON. Prices and stock are sample values. The responsive storefront has search, category and color filters, name and price sorting, and a floating cart shortcut. Product details include gallery controls, zoom, availability, reviews from eligible customers, related products, and return-to-card navigation. One to four remaining units show an exact stock count, and zero disables purchase.
- **Cart and wishlist.** Guest carts and favorites are retained in the browser. Signing in merges both into the customer’s PostgreSQL records. Cart unit IDs make guest merge retries safe and preserve unpurchased items through checkout. Pending payments hold the corresponding cart units, confirmation removes them, and cancellation releases them. Products above ₹50,000 have a one-unit limit. Other products allow up to five, subject to stock. Product hearts open the saved collection under **Profile → Wishlist**.
- **Account security.** Registration, email/password sign-in, and mobile OTP sign-in lead to the same account. Email inputs accept Gmail and Outlook. Indian mobile inputs accept ten digits and are stored with +91. OTP dialogs support registration, contact verification, and recovery. Verified contact changes retain the current session. Password changes and resets expire all sessions. Resend and Twilio require provider credentials. The opt-in local OTP demo shows codes on a loopback-only development backend.
- **Address book and checkout.** Checkout selects the profile’s default address and its phone number. Customers can make another address default, select a different delivery address, or open and hide the new-address form. Six-digit PIN lookup suggests the district and state. Both fields can be edited.
- **Order history and invoices.** Orders retain delivery and item price snapshots. My Orders lists product names, small photos, quantities, order status, and the delivery city and state. Order details show an invoice number, in-page PDF preview, direct download, and cancellation status. Eligible cancellations release stock once. The invoice shows item lines and a charge breakdown. ShopVerse currently stores no separate GST amount and charges no separate convenience or platform fee.
- **Payments.** Cash on delivery is available through ₹30,000. The opt-in demo offers card, UPI, and QR. Card fields validate and format the expiry against today, with CVV on the reverse. The optional saved demo card contains only the name, expiry, and last four digits on the same browser. Demo QR orders hold stock for up to 15 minutes and can be approved or cancelled on the scan page. Hosted Razorpay Test Mode uses provider verification and signed webhooks or manual refresh.
- **Recommendations and experiment.** The Java ranker combines category affinity and rating at 70/30 weights. Affinity uses eligible purchases and recent views and cart additions. The candidate list contains in-stock items and excludes previously ordered products. [The offline evaluator](research/evaluate_recommendations.py) compares top-rated, purchase-only, and interaction-aware ranking on a chronological synthetic holdout. Interaction-aware NDCG@4 was 0.1666, compared with 0.1041 for purchase-only and 0.0457 for top-rated. The generator favors persistent category preferences, so report these as simulation results.

Product names and photos in the wishlist, cart, and order history open product details. Storefront and wishlist cards link directly to the product, and the rest of each My Orders row opens the order. Product details link back to the originating view and show product information, every available photo, similar products, and public customer reviews in that order. The presentation hides the internal product ID, supports cursor-following photo zoom, and lets customers adjust or remove their cart items on the page. Eligible customers can save or update a review.

The admin-only dashboard covers customer details, changes and deletion, inventory, order fulfilment, registration and product category charts, and recent session activity. Account deletion disables sign-in and clears saved account data while retaining order records. Shipment location and status changes appear in customer order history. Local administrator provisioning uses the optional environment values documented in the README.

Administrators can add regular customer accounts, publish catalog products, and edit existing listings, including price, stock, description, category, color, and photo URLs.

Checkout deducts each ordered quantity from PostgreSQL inventory. Pending online orders hold stock, eligible cancellations and expired payments release it, and repeated checkout requests do not deduct it again. Catalog, product detail, and recommendation requests fetch fresh stock when loaded.

## Verification

- **Checkpoint checks.** Frontend lint and production build passed. All 23 backend tests passed against local PostgreSQL, including admin authorization, account and product creation, product updates, shipment updates, and stock restoration on cancellation.
- **Browser checks.** Verified the 183-product storefront, cart quantity limits, OTP popup and contact update session continuity, address selection and live PIN lookup, invoice preview and download, card expiry validation, and the account cart and wishlist flow. Two signed-in cart units and three guest units merged into five and remained visible in a fresh browser. Added, restored, and removed wishlist items using a temporary account.
- **Admin browser checks.** Verified hover-expanded navigation, interactive charts, customer and order controls, mobile layout, and administrator sign-in against the running local backend.
- **QR checks.** Verified the demo approval interface in a phone-sized browser and cancellation with stock restoration through the live Wi-Fi endpoint. Physical phone testing and hosted Razorpay Test Mode with provider credentials remain pending.
- **Publishing.** The GitHub history is the source of truth for the latest published commit. This checkpoint covers the storefront, recommendations, account carts, wishlist, order handling, and demo payments in the current repository.

## Remaining work

1. **Catalog and feedback.** Add more correctly matched photos and verified specifications where missing. Collect genuine product feedback and label synthetic fixtures.
2. **Customer operations.** Add order pagination, shipment event history, order and recommendation notifications, and provider-managed saved payment methods.
3. **Payment and contact providers.** Validate hosted Razorpay success, failure, and signed webhooks over HTTPS. Prepare live reconciliation and refunds. Configure Resend and Twilio and verify delivery. Implement recorded GST or fees only when checkout has the applicable rates, amounts, and order snapshots.
4. **Research.** Collect consented or appropriately anonymized interaction data and record its provenance. Define train, validation, and test periods, compare more rankers, and report Precision@K, Recall@K, NDCG@K, coverage, diversity, and latency.
5. **Deployment.** Add durable schema migrations, role-specific authorization for catalog writes, CI, and isolated integration infrastructure. Verify accessibility, performance, production session settings, and secrets management.
6. **Submission.** Complete the architecture and data-flow diagrams, methodology, results and limitations, dissertation, slides, and viva demo.

Update this file when implementation, verification, or the next work item changes. Keep credentials and customer data out of Git.
