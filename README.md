# ShopVerse

ShopVerse is an M.Tech e-commerce project focused on personalized, inventory-aware product recommendations. The application includes a searchable catalog, account and guest carts, customer accounts, cash-on-delivery checkout, saved delivery addresses, order history, and personalized recommendations.

Guest carts are saved in the browser. Signing in merges those items into the account’s database cart, subject to stock and quantity limits. The account cart is available across sessions and devices.

Use the heart on a product card or detail page to save it to **Profile → Wishlist**. Guest favorites saved in the browser merge into the account’s wishlist when the customer signs in.

## Account verification and password recovery

During sign-up, customers can enter an optional mobile number and verify it by SMS after the account is created. A rejected or skipped mobile verification leaves email sign-in available. On the sign-in page, **Email and password** and **Mobile code** open the same account. Mobile sign-in requires a previously verified number.

Account email fields accept `@gmail.com` and `@outlook.com`. Sign-up, sign-in, contact changes, and recovery use exactly 10 mobile digits. The backend adds India's `+91` prefix before storing a verified number or sending an SMS. Existing account addresses are preserved. Accounts with other email domains can sign in using a previously verified Indian mobile.

In **Profile settings**, customers can verify a new email or mobile number with a six-digit code and change their password using the current password. **Forgot password?** accepts the registered email address or verified mobile number. Code entry appears in a compact dialog. Verifying a new contact keeps the current session signed in and expires other sessions. Password changes and resets expire all sessions. Codes expire after ten minutes, allow up to five attempts, and can be used once.

### Local OTP demo

Set these variables before starting the backend to show a generated six-digit code in the popup during sign-up, contact changes, mobile sign-in, and password recovery. Use this mode with local test accounts and keep the service on loopback. Demo codes expire on backend restart.

```powershell
$env:SPRING_PROFILES_ACTIVE = "dev"
$env:SERVER_ADDRESS = "127.0.0.1"
$env:SHOPVERSE_OTP_DEMO = "true"
```

If an earlier sign-up could not verify a mobile, sign in with email and open **Profile → Settings → Mobile number** to add and verify it. The verified number then appears in Settings and can be used for mobile sign-in.

### Email and SMS delivery

Set the delivery variables in the backend environment. Keep `SHOPVERSE_OTP_SECRET` stable across backend restarts and instances. Use a randomly generated value of at least 32 bytes. Keep this value and all provider credentials out of Git.

PowerShell can generate a value without displaying it:

```powershell
$env:SHOPVERSE_OTP_SECRET = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

Run this when setting up a new secret. Save it in your local secret store before using OTPs across restarts.

- Email uses `SHOPVERSE_RESEND_API_KEY` and `SHOPVERSE_OTP_EMAIL_FROM`. Configure a sender that your Resend account can use. [Resend send email API](https://resend.com/docs/api-reference/emails/send-email)
- SMS uses `SHOPVERSE_TWILIO_ACCOUNT_SID`, `SHOPVERSE_TWILIO_AUTH_TOKEN`, and `SHOPVERSE_TWILIO_SMS_FROM`. Use a sender enabled for Indian recipients. [Twilio Messages API](https://www.twilio.com/docs/messaging/api/message-resource)

The example environment file lists the keys. Contact verification remains unavailable for channels that are missing configuration. Recovery displays the same acknowledgement for matching and non-matching contacts.

## Product details

The development catalog seeds 183 distinct products across 22 categories with matching product photos from [DummyJSON](https://dummyjson.com/docs/products). INR prices and inventory are for demonstration. Visible catalog cards rotate through the photos available for each item, with gallery controls on product details. Cards and product details show the remaining count at one to four units and mark zero as out of stock. Products above ₹50,000 are limited to one unit per order. Products priced ₹50,000 or less are limited to five, subject to available stock.

## Orders and payments

After checkout, ShopVerse opens the saved order details, including a stable invoice number derived from the order ID. The action row lets customers preview or download an eligible invoice and request cancellation when available. The PDF includes delivery and payment details, item quantities and prices, and a charges breakdown. ShopVerse currently charges no separate convenience or platform fee and stores no separate GST amount. The profile menu contains account settings, an address book, a checkout payment preference, notification preferences, and logout. Current notification settings save preferences, with delivery pending.

Eligible pre-shipment orders can be cancelled with a reason. Cancelling an unpaid online order requires closing its Razorpay link. Captured online payments require a separate refund flow. Saved card tokenization is pending.

Checkout deducts the purchased quantity from each product's available stock in PostgreSQL. Pending online payments hold that stock until confirmation, cancellation, or expiry. Eligible cancellations and expired payments restore stock. Retrying the same order request keeps the original order and stock deduction.

Cash on delivery is available up to and including ₹30,000. Checkout disables it above the limit, and the server checks the total using current product prices.

For hosted online checkout, configure `SHOPVERSE_RAZORPAY_KEY_ID` and `SHOPVERSE_RAZORPAY_KEY_SECRET` in the backend terminal before startup. Only Razorpay Test Mode keys are accepted. Open the hosted payment page from the order details or scan its checkout QR on another device, and choose an available method on Razorpay. Select **Check payment status** after payment. The server confirms the order once Razorpay reports the full amount captured.

Pending test payments hold stock. ShopVerse releases it when Razorpay confirms that an unpaid link was cancelled or expired. For automatic updates, configure a Razorpay **Test Mode** webhook at `/api/payments/razorpay/webhook` on a reachable HTTPS backend. Set the same signing secret in `SHOPVERSE_RAZORPAY_WEBHOOK_SECRET` and subscribe to `payment_link.paid`, `payment_link.cancelled`, and `payment_link.expired`. **Check payment status** still works for a localhost-only setup. [Razorpay Payment Links webhook events](https://razorpay.com/docs/webhooks/payment-links/)

To demonstrate checkout without a Razorpay account, set `$env:SHOPVERSE_PAYMENT_SIMULATION_ENABLED = "true"` in the local backend terminal. Card and UPI demo fields are validated in the browser and kept out of order requests. The QR option holds stock for up to 15 minutes while the order is pending. Approving confirms the order, while cancelling or expiring it releases stock.

For phone testing on the same Wi-Fi, run the built frontend preview bound to your LAN IP with `npm run preview -- --host <LAN-IP> --port 5176 --strictPort`. Set `VITE_QR_APPROVAL_ORIGIN=http://<LAN-IP>:5176` in the desktop storefront environment before starting Vite. The approval page uses the same-origin QR API proxy. Keep the backend bound to loopback. In a hosted setup, serve the approval page and proxy its QR endpoint under the same HTTPS origin.

## Admin dashboard

Set `SHOPVERSE_ADMIN_EMAIL` and `SHOPVERSE_ADMIN_PASSWORD` in the backend environment before startup to provision an administrator. Use a Gmail or Outlook address and a password of at least 12 characters and at most 72 UTF-8 bytes. To grant admin access to an existing account, provide its current password. Keep these values in ignored local configuration.

Sign in with the administrator account and open [Admin Dashboard](http://localhost:5173/admin) or choose it from Profile. The dashboard shows customer and catalog counts, registration and category charts, recent orders, and accounts active within the last two minutes on the running server. Admins can view customer profiles and addresses, edit name, email, and notification preferences, and delete accounts. Deletion disables login, removes saved account data, and retains past orders. Accounts with pending payments require resolution before deletion.

Order actions follow fulfilment and payment rules. Admins can record shipment location and advance eligible orders to shipped or delivered. Customers see the updates in My Orders. Administrator mobile sign-in and password recovery require configured OTP delivery. Local demo OTPs do not grant administrator access.

Use **Customers → Add customer** to create a regular account with an initial password. In **Products**, use **Add product** to publish a listing and **Edit product** to update its description, photos, pricing, category, color, or available stock.

## Recommendations

The storefront ranks in-stock products using category affinity from the signed-in customer's activity and product ratings. It excludes previously ordered products. Guests and customers without relevant activity see top-rated picks. Category affinity contributes 70% of the score and rating contributes 30%.

Category affinity counts five points per unit ordered on non-cancelled orders, three per add-to-cart interaction, and one per product detail view. Views and cart activity count for 30 days, with at most ten events per type and category contributing to the score. Only signed-in activity is recorded.

### Offline evaluation

Run from the repository root with Python 3. The script uses only the standard library and generates its own synthetic catalog and events.

```powershell
python research/evaluate_recommendations.py --seed 2026 --users 300 --k 4
```

The rankers receive activity before day 60. The evaluation checks whether their ranked lists contain eligible purchases on days 60–73. All rankers use the same in-stock candidates and exclude previously purchased products. Scores are averaged across users. Coverage is the share of the in-stock catalog recommended to at least one user.

| Ranker | Precision@4 | Recall@4 | NDCG@4 | Coverage |
| --- | ---: | ---: | ---: | ---: |
| Top-rated | 0.0350 | 0.0467 | 0.0457 | 6.98% |
| Purchase-only | 0.0833 | 0.1111 | 0.1041 | 59.30% |
| Interaction-aware | 0.1367 | 0.1822 | 0.1666 | 59.30% |

The generator gives customers persistent category preferences, so the comparison favors rankers that can recover those preferences. Ratings and stock are fixed at the cutoff, and the Python evaluator mirrors the Java scoring rules. These results describe simulated behavior. Measuring performance on real customer histories and tuning the weights on separate validation data remain future work.

## Local setup on Windows

You need Java 21, Node.js 22.12 or newer, npm, and Docker Desktop. Run the commands below in PowerShell from the repository root unless the steps indicate otherwise.

### 1. Start PostgreSQL

Create a local `.env` in the repository root with `POSTGRES_PASSWORD` set to your development database password. For an existing ShopVerse database volume, use the password it was initialized with.

```powershell
docker compose up -d postgres
docker compose ps
```

### 2. Start the backend

In the same terminal, load the PostgreSQL password from the Compose configuration without displaying it, then start Spring Boot.

```powershell
$env:DB_PASSWORD = (docker compose config --format json | ConvertFrom-Json).services.postgres.environment.POSTGRES_PASSWORD
$env:JAVA_TOOL_OPTIONS = "-Duser.timezone=UTC"
$env:SPRING_PROFILES_ACTIVE = "dev"
Set-Location backend
.\mvnw.cmd spring-boot:run
```

The backend defaults to PostgreSQL on port `5433` with database `shopverse` and user `shopverse_user`. See [backend/.env.example](backend/.env.example) for the supported environment variables. Set `SHOPVERSE_DEMO_PASSWORD` in the backend terminal before startup if you want the dev seeder to create demo customer accounts.

- [API health](http://localhost:8080/api/health)
- [Swagger UI](http://localhost:8080/swagger-ui/index.html)

### 3. Start the frontend

In a second PowerShell terminal, start from the repository root.

```powershell
Set-Location frontend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd ci
npm.cmd run dev
```

Open [the storefront](http://localhost:5173). Use `localhost` for both the storefront and API so local CORS and session cookies work as configured.

## Checks

- From `frontend`, run `npm.cmd run lint` and `npm.cmd run build`.
- From `backend`, run `.\mvnw.cmd test` with PostgreSQL running and the database password and UTC setting from step 2 applied.
- For a manual session check, register a test account first. While signed out, add a product to the cart and open checkout. Sign in when redirected and verify the return to checkout. After refreshing, check that the session is still active. Then sign out and confirm checkout redirects to sign-in.
- To verify cart merging, add two units of an in-stock product while signed in, sign out, add three as a guest, then sign back in. The account cart should contain five units if the product permits that quantity. Save a product with its heart and verify it appears under **Profile → Wishlist** after signing in from another browser.
- To verify stock, add a test product with five units in the admin dashboard, place a cash-on-delivery order for two, then reload the product list and storefront. The dashboard should show three units and the storefront should show **Only 3 left**. Cancel the order before shipment and verify the dashboard returns to five.
