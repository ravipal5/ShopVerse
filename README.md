# ShopVerse

ShopVerse is an e-commerce storefront with personalized recommendations, a shopping assistant, and inventory-aware checkout. It includes a customer storefront and an administration dashboard.

## Storefront

- **Find and compare products.** Search the catalog, expand the filters in the left sidebar, and select several values in one group. For example, choose Dell and Asus under Brand, then apply a price range. Processor, screen size, storage, and memory appear when the results provide those details.
- **Review product details.** Browse product photos and specifications, check stock, and read customer reviews. Signed-in customers can rate products with stars and edit their own reviews.
- **Save products for later.** Guest carts and wishlists are saved in the browser and merge with the account when the customer signs in. Cart quantities are checked against stock.
- **Check out and track orders.** Choose a saved delivery address or add a new one. View order details, shipment updates, and eligible invoices. Orders can be cancelled while their fulfilment and payment status permits it.
- **Manage an account.** Customers can update verified contact details, change or recover a password, and save address, payment, and notification preferences.

## Recommendations and AI Assistant

ShopVerse ranks in-stock suggestions using category affinity and catalog ratings. Search and assistant activity can build a homepage with several shopping interests. A recommendation row can show alternatives from the same category and price range.

The context-aware **AI Assistant** can find products, answer product questions, compare any two selected results, open account pages, and help manage carts and wishlists. Checkout and account verification use the corresponding ShopVerse screens. Chats start fresh on navigation or reload.

The local catalog assistant works with the database. An optional Gemini integration helps signed-in shoppers with ambiguous requests and product questions using listing data and available references.

## Admin dashboard

Administrators can view activity and catalog metrics, add and edit products and customers, manage stock, and update order fulfilment and shipment location. Provision the first administrator by setting `SHOPVERSE_ADMIN_EMAIL` and `SHOPVERSE_ADMIN_PASSWORD` before starting the backend. Provisioning an existing account requires its current password.

## Local setup

**Requirements** — Java 21, Node.js 22.12 or newer, npm, and Docker with Compose. These commands use PowerShell on Windows.

### 1. Start PostgreSQL

From the repository root, create an ignored `.env` with `POSTGRES_PASSWORD` set to the development database password. For an existing Docker volume, use its current password.

```powershell
docker compose up -d postgres
```

### 2. Start Spring Boot

From the repository root in the backend terminal:

```powershell
$env:DB_PASSWORD = (docker compose config --format json | ConvertFrom-Json).services.postgres.environment.POSTGRES_PASSWORD
$env:JAVA_TOOL_OPTIONS = "-Duser.timezone=UTC"
$env:SPRING_PROFILES_ACTIVE = "dev"
Set-Location backend
.\mvnw.cmd spring-boot:run
```

The API runs on port **8080** and PostgreSQL is exposed on **5433**. The `dev` profile seeds up to **208 listings across 24 categories**. Use `catalog-seed` to load just the catalog. The seeder preserves existing prices and inventory. Sample photos and base catalog data are provided by DummyJSON. Demo prices, stock levels, and seeded ratings are intended for testing. [DummyJSON catalog documentation](https://dummyjson.com/docs/products)

### 3. Start the React storefront

From the repository root in a second terminal:

```powershell
Set-Location frontend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd ci
npm.cmd run dev
```

Use `localhost` for both services so local sessions and CORS work with the default settings. [Storefront](http://localhost:5173) · [API health](http://localhost:8080/api/health) · [Swagger UI](http://localhost:8080/swagger-ui/index.html)

## Optional configuration

Set backend variables in the terminal that starts Spring Boot. The repository includes examples for the backend and frontend. Keep live credentials in local environment variables or your secret store. [Backend environment example](backend/.env.example) · [Frontend environment example](frontend/.env.example)

| Feature | Configuration |
| --- | --- |
| Gemini | Set `GEMINI_API_KEY` to enable Gemini product answers and command interpretation. The default model is `gemini-3.1-flash-lite`. Enable `SHOPVERSE_GEMINI_GOOGLE_SEARCH_ENABLED` only for a project with Search grounding access. |
| Contact verification | Configure `SHOPVERSE_OTP_SECRET` and the Resend or Twilio delivery variables. For loopback-only customer testing, set `SHOPVERSE_OTP_DEMO=true` and `SERVER_ADDRESS=127.0.0.1`. |
| Hosted test payments | Set `SHOPVERSE_RAZORPAY_KEY_ID` and `SHOPVERSE_RAZORPAY_KEY_SECRET` to Razorpay Test Mode values. Set `SHOPVERSE_RAZORPAY_WEBHOOK_SECRET` if using the payment-link webhook. |
| Checkout simulation | Set `SHOPVERSE_PAYMENT_SIMULATION_ENABLED=true` for local card, UPI, and QR approval flows. |

To set the Gemini key from a masked prompt in Windows PowerShell 5.1 or PowerShell 7:

```powershell
$key = Read-Host "Gemini API key" -AsSecureString
$env:GEMINI_API_KEY = [System.Net.NetworkCredential]::new("", $key).Password
Remove-Variable key
```

Then start the backend from that terminal. Gemini receives eligible product questions and relevant catalog details. Google may use free-tier prompts to improve its services. [Gemini API pricing and data handling](https://ai.google.dev/gemini-api/docs/pricing)

## Checkout rules

- Cash on delivery is available for totals up to **₹30,000**.
- Products priced above **₹50,000** are limited to one unit. Other products are limited to five units, subject to stock.
- Orders deduct stock. Pending online payments hold inventory, and eligible cancellations or expirations restore it.
- Order details include an invoice number, in-page PDF preview, and a download action. The PDF reflects the charges recorded by ShopVerse.

## Verification

- Run `npm.cmd run lint` and `npm.cmd run build` from `frontend`.
- Run `.\mvnw.cmd test` from `backend` with PostgreSQL running and the database environment set.
- Search for **iPhone 13 Pro** in a fresh dev database. Select **128 GB** and **512 GB**, then turn on **In stock only**. The 128 GB listing starts with two units. The 512 GB listing starts out of stock.

## Technology

| Layer | Stack |
| --- | --- |
| Storefront | React, TypeScript, Vite, Tailwind CSS |
| Backend | Java 21, Spring Boot, Spring Security, Spring Data JPA |
| Data | PostgreSQL, Docker Compose |
| Integrations | Gemini, Razorpay Test Mode, Resend, Twilio |
