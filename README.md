# ShopVerse

ShopVerse is an e-commerce storefront with personalized recommendations, a shopping assistant, and inventory-aware checkout. It includes a customer storefront and an administration dashboard.

## Storefront

- **Find and compare products.** Search the catalog, expand the filters in the left sidebar, and select several values in one group. For example, choose Dell and Asus under Brand, then apply a price range. Processor, screen size, storage, and memory appear when the results provide those details.
- **Review product details.** Browse product photos and specifications, check stock, and read customer reviews. Signed-in customers can rate products with stars and edit their own reviews.
- **Save products for later.** Guest carts and wishlists are saved in the browser and merge with the account when the customer signs in. Cart quantities are checked against stock.
- **Check out and track orders.** Choose a saved delivery address or add a new one. View order details, shipment updates, and eligible invoices. Orders can be cancelled while their fulfilment and payment status permits it.
- **Manage an account.** Customers can update verified contact details, change or recover a password, and save address, payment, and notification preferences.

## Recommendations and AI Assistant

ShopVerse groups signed-in activity by category using searches, product views, wishlist saves, cart additions, and completed purchases. Activity from the last 30 days contributes to category affinity, with its weight halving after ten days. The homepage makes room for several active categories and applies a recorded search budget only to its category. **Not interested** hides that product for the account and **Undo** restores it. Guest search picks and dismissals stay in the browser.

Within each category, candidates score higher when they match search terms, selected brand or color, and known specifications. Products the shopper recently engaged with help estimate preferred price and features. Recommendations exclude unavailable products and respect the category's saved price range. Dismissing a product also lowers the priority of close matches.

**Best products for you** shows one leading match per active interest. **More like your picks** groups up to three alternatives per interest, with a short reason on each card.

The admin overview reports homepage recommendation activity separately for top picks and alternatives. A card counts as seen after half of it is visible for 500 ms, or when a shopper interacts with it directly. Each card exposure can contribute one click, wishlist save, and successful cart addition.

The context-aware **AI Assistant** can find products, answer product questions, compare any two selected results, open account pages, and help manage carts and wishlists. Checkout and account verification use the corresponding ShopVerse screens. Chats start fresh on navigation or reload.

The local catalog assistant works with the database. An optional Gemini integration helps signed-in shoppers with ambiguous requests and product questions using listing data and available references.

## Admin dashboard

Administrators can view activity and catalog metrics, add and edit products and customers, manage stock, and update order fulfilment and shipment location. Provision the first administrator by setting `SHOPVERSE_ADMIN_EMAIL` and `SHOPVERSE_ADMIN_PASSWORD` before starting the backend. Provisioning an existing account requires its current password.

## Local setup

**Requirements** — Java 21, Node.js 24, npm, and Docker with Compose. These commands use PowerShell on Windows.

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

The API runs on port **8080** and PostgreSQL is exposed on **5433**. The `dev` profile seeds up to **208 listings across 24 categories**. Use `catalog-seed` to load just the catalog. The seeder preserves existing prices and inventory. Sample photos and base catalog data are provided by DummyJSON. Demo prices, stock levels, and sample ratings are intended for testing. [DummyJSON catalog documentation](https://dummyjson.com/docs/products)

Six catalog listings use Notebookcheck's published weighted review score divided by 20. ShopVerse labels these as editorial ratings. Customer review averages come from ShopVerse reviews. Published scores describe the reviewed configuration, and existing catalog ratings take precedence when seeding.

| Product | Editorial rating |
| --- | ---: |
| [iPhone 13 Pro](https://www.notebookcheck.net/Apple-iPhone-13-Pro-Review-Bombastic-smartphone-with-minor-weaknesses.572211.0.html) | 4.55 / 5 |
| [Realme C35](https://www.notebookcheck.net/realme-C35-smartphone-review-Great-features-for-under-200-euros.617088.0.html) | 3.90 / 5 |
| [Samsung Galaxy S10](https://www.notebookcheck.net/Samsung-Galaxy-S10-Smartphone-Review.414549.0.html) | 4.35 / 5 |
| [MacBook Pro 14, 2021 M1 Pro](https://www.notebookcheck.net/Apple-MacBook-Pro-14-2021-M1-Pro-Laptop-in-Review-How-much-Pro-do-you-get-with-the-base-model.576665.0.html) | 4.65 / 5 |
| [Dell XPS 13 9300](https://www.notebookcheck.net/Dell-XPS-13-9300-Laptop-Review-Smaller-but-slower-CPU.458539.0.html) | 4.45 / 5 |
| [Lenovo Yoga 920](https://www.notebookcheck.net/Lenovo-Yoga-920-13IKB-i7-8550U-FHD-Convertible-Review.260198.0.html) | 4.35 / 5 |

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

## CI and releases

### Production error tracking

Create separate React and Spring Boot projects in Sentry to see storefront and API failures in their Issues views. Set `VITE_SENTRY_DSN` as a GitHub Actions repository variable for a production storefront build, and set `SHOPVERSE_SENTRY_DSN` in the backend deployment environment. The browser DSN is embedded in the storefront build, so rebuild it after changing the variable. The backend reads its DSN at startup. Both integrations stay inactive without a DSN.

Optionally set `VITE_SENTRY_ENVIRONMENT` and `SHOPVERSE_SENTRY_ENVIRONMENT` to distinguish staging from production. The integrations strip request data, user fields, breadcrumbs, and raw exception messages before sending error events. Checkout and cart reporting use operation labels. Tracing and session replay are disabled.

The [GitHub Actions workflow](.github/workflows/shopverse.yml) runs for pull requests into `main`, pushes to `main`, version tags, and manual runs. The backend job runs the Maven tests against an isolated PostgreSQL 17 service, packages the Java 21 application, and checks that the packaged API starts. The frontend job installs from the npm lockfile, runs ESLint and the cart and checkout tests, and builds the storefront.

### Manual pull request merges

1. Push your changes to a feature branch and open a pull request targeting `main`.
2. In the pull request's checks, confirm **Frontend lint and build** and **Backend tests and package** both succeeded for the latest commit. Check again after every new push.
3. Mark the pull request ready if it is a draft, complete its [merge checklist](.github/pull_request_template.md), and merge manually in GitHub.

ShopVerse uses this checklist as a manual convention. Keep changes on feature branches until both checks pass and use the pull request to merge them into `main`.

After a successful push to `main`, the backend JAR and frontend archive are available under the workflow run’s **Artifacts**. Pushing a version tag such as `v1.0.0` runs the same checks and publishes the two packages and `SHA256SUMS` to GitHub Releases.

For a hosted storefront build, set the public API URL in the repository variable `VITE_API_BASE_URL` before running the workflow. It defaults to `http://localhost:8080` for local use. The workflow delivers release packages. A hosting environment, routing for the storefront and API, and deployment credentials are configured separately.

## Verification

Run `node frontend/scripts/evaluate-homepage.mjs` from the repository root with the seeded storefront running. The script uses Playwright with Chromium and scores the first five cards actually rendered in each placement against fixed example judgments. Make Playwright available to Node or set `SHOPVERSE_PLAYWRIGHT` to your local Playwright module path. The browser evaluation keeps its synthetic sessions out of the activity report.

- Run `npm.cmd run lint`, `npm.cmd test`, and `npm.cmd run build` from `frontend`. The frontend tests use a simulated browser and mock API calls, so they can run without the backend or PostgreSQL.
- CI checks changed frontend source and configuration files with Prettier and changed Java files with Spotless. Both checks use the same fixed adoption baseline to avoid a repository-wide reformat. From `frontend`, run `npm.cmd run format:check` or `npm.cmd run format`. From `backend`, run `.\mvnw.cmd spotless:check` or `.\mvnw.cmd spotless:apply`. The baseline commit must be available in your Git checkout.
- The Chromium cart-to-order test runs in the backend CI job using the packaged API and a seeded test database. To run it locally, start the API with a dedicated test database and the `catalog-seed` profile, leave port 5173 free, then run `npx.cmd playwright install chromium` and `npm.cmd run test:e2e` from `frontend`. The test creates a shopper and places a cash-on-delivery order in that database.
- CI runs `npm audit --audit-level=moderate` against the frontend lockfile and scans the resolved Maven dependency inventory, including test dependencies, with OSV-Scanner. [Dependabot](.github/dependabot.yml) checks npm, Maven, and GitHub Actions for updates weekly.
- Review backend dependency changes in the versioned [Maven dependency tree](backend/maven-dependencies.txt). It records direct and transitive dependencies and their scopes, including test dependencies. After a Maven dependency change, regenerate it from `backend` and include the diff in the same pull request. CI compares the snapshot with a freshly resolved tree. Maven continues to resolve dependencies from the POM.

  ```powershell
  .\mvnw.cmd --batch-mode --no-transfer-progress org.apache.maven.plugins:maven-dependency-plugin:3.10.0:tree "-DoutputFile=maven-dependencies.txt"
  ```
- Run `.\mvnw.cmd test` from `backend` with PostgreSQL running and the database environment set.
- Search for **iPhone 13 Pro** in a fresh dev database. Select **128 GB** and **512 GB**, then turn on **In stock only**. The 128 GB listing starts with two units. The 512 GB listing starts out of stock.

## Recommendation evaluation

The backend benchmark uses 24 fixed shopper scenarios and graded relevance judgments on the seeded catalog. It compares the earlier ranking with the preference-aware ranking at five results. The test runs in CI.

| Scenario | Cases | Baseline Hit Rate@5 | Updated Hit Rate@5 | Baseline NDCG@5 | Updated NDCG@5 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Guests | 6 | 0.333 | 0.333 | 0.128 | 0.167 |
| New accounts | 6 | 0.333 | 0.333 | 0.128 | 0.167 |
| Multiple interests | 6 | 0.833 | 1.000 | 0.392 | 0.916 |
| Changing preferences | 6 | 1.000 | 1.000 | 0.659 | 0.944 |
| Overall | 24 | 0.625 | 0.667 | 0.327 | 0.548 |

Reproduce the benchmark with `.\mvnw.cmd -Dtest=HomepageRankingBenchmarkTest test` from `backend`. The browser evaluation described above measures rendered recommendation cards separately. The fixed judgments and synthetic histories support reproducible comparisons. Measuring results for real shoppers requires independently collected relevance judgments and consented interaction data.

## Technology

| Layer | Stack |
| --- | --- |
| Storefront | React, TypeScript, Vite, Tailwind CSS |
| Backend | Java 21, Spring Boot, Spring Security, Spring Data JPA |
| Data | PostgreSQL, Docker Compose |
| Integrations | Gemini, Razorpay Test Mode, Resend, Twilio |
