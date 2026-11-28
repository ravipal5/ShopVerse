# ShopVerse

ShopVerse is an M.Tech e-commerce project focused on personalized, inventory-aware product recommendations. The current application includes a searchable product catalog, product details, an in-memory cart, account registration and sign-in, and cash-on-delivery checkout with stock validation. Online payments, order history, and recommendation experiments are pending.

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
