# FinPortfolio Backend

The Express + MongoDB API for FinPortfolio. It currently provides:

* **Accounts and login:** registration, login, "who am I?", logout (JWT in an HttpOnly cookie) and a health check.
* **Investment management:** each user's own investments (stocks, bonds, mutual funds, fixed deposits, real estate)
  with create, list, read, update and delete.
* **Investor Profile and risk assessment:** one profile per user (goal, horizon, liquidity, experience, optional
  date of birth, retirement age and monthly investment capacity). The risk score and the Conservative / Moderate /
  Aggressive category are calculated on the server from three questions.
* **AI providers:** two reusable, hardened services with identical error codes: **Groq** (the default, chat
  completions with a strict JSON schema) and **Google Gemini**. `AI_PROVIDER` in `.env` picks one. There is no
  automatic fallback and no automatic retry.
* **Profile-based AI portfolio analysis:** compares a user's investments with their Investor Profile using facts
  calculated by the backend plus an AI-written, validated assessment. Suggestions only: nothing is changed.

The React frontend (project root, `src/`) uses the authentication, investment and Investor Profile endpoints.
The portfolio analysis endpoint is backend-only so far: no screen uses it yet.

---

## 1. How the pieces talk to each other

```
 Browser (React, http://localhost:5173)                Backend (Express, http://localhost:5000)            MongoDB Atlas
 ───────────────────────────────────────               ─────────────────────────────────────              ───────────────
 Login form ── POST /api/auth/login ──────────────────▶ validate input
   (email + password, credentials: 'include')            find user ─────────────────────────────────────▶  users collection
                                                         compare password with stored bcrypt hash  ◀────── (name, email, hash)
                                                         sign a JWT with JWT_SECRET
 ◀── 200 { user } + Set-Cookie: finportfolio_token ───── put the JWT in an HttpOnly cookie
 (browser stores the cookie; JavaScript cannot read it)

 Any later request ── GET /api/auth/me ───────────────▶ cookie-parser reads the cookie
   (browser attaches the cookie automatically)           protect middleware verifies the JWT
 ◀── 200 { user } ───────────────────────────────────── loads the user and replies
```

Key ideas:

* **Password hashing (bcrypt):** passwords are never stored. Only a one-way hash is saved, so even someone who
  reads the database cannot see the passwords.
* **JWT:** a signed note saying "this is user X, valid until date Y". Only the server knows `JWT_SECRET`, so
  nobody can forge one.
* **HttpOnly cookie:** the JWT lives in a cookie that JavaScript cannot read. A malicious script injected into
  the page therefore cannot steal the login. The token is never put in `localStorage`.
* **Persistence:** the browser sends the cookie with every request, so a page refresh does not log you out.
  React simply asks `/api/auth/me` when the app loads.

---

## 2. Folder structure

```
backend/
├── server.js                  Entry point: checks settings, connects to MongoDB, THEN starts listening
├── app.js                     Builds the Express app: security middleware, routes, error handling
├── config/
│   ├── env.js                 Reads .env once, exposes `config` (including Gemini settings), checks they are sensible
│   └── db.js                  Connects to MongoDB with Mongoose and explains connection failures clearly
├── models/
│   ├── User.js                User schema; hashes the password before saving; comparePassword(); hides the hash
│   ├── Investment.js          Investment schema (owner, name, type, amounts, date...) and the five asset types
│   ├── InvestorProfile.js     One profile per user: goal, risk answers + score, horizon, liquidity, experience, optional fields
│   └── AnalysisCache.js       The user's latest successful AI analysis (one per user): fingerprint, result, 24-hour expiry
├── controllers/
│   ├── authController.js      register, login, me, logout: the actual logic of each endpoint
│   ├── investmentController.js  list, create, read, update, delete investments (always scoped to the logged-in user)
│   ├── investorProfileController.js  get and save (create or update) the logged-in user's Investor Profile
│   └── portfolioAnalysisController.js  Profile-based analysis: loads the user's own data, answers from the saved analysis when nothing changed, otherwise generates and saves
├── routes/
│   ├── authRoutes.js          Connects URLs (/register, /login...) to controllers and middleware
│   ├── investmentRoutes.js    Investment URLs; every one requires login; rejects malformed ids
│   ├── investorProfileRoutes.js  GET and PUT /api/investor-profile; both require login
│   └── portfolioAnalysisRoutes.js  POST /api/portfolio-analysis/profile-based: login, saved-analysis check, then the per-user limiter, then generation
├── services/
│   ├── groqService.js         Reusable Groq client (native fetch, one attempt): prompt in, text out, errors turned into GroqError codes
│   ├── geminiService.js       Reusable Gemini (Google AI) client: prompt in, text out, errors turned into GeminiError codes
│   ├── profileAnalysisService.js  Profile-based analysis: metrics -> prompt -> chosen provider (Groq or Gemini) -> validated JSON
│   └── analysisCacheService.js  Finds and saves the user's saved analysis (24-hour lifetime); a cache problem never breaks the analysis
├── middleware/
│   ├── authMiddleware.js      `protect`: verifies the cookie's JWT and loads the user for protected routes
│   ├── rateLimiter.js         Rate limits: per IP for the API, logins and sign-ups; per user for AI analysis
│   └── errorHandler.js        404 handler + one central place that turns errors (Groq, Gemini and invalid-answer errors) into JSON responses
├── utils/
│   ├── generateToken.js       Creates the JWT and sets/clears the auth cookie
│   ├── validators.js          Server-side checks and cleaning of incoming data (auth, investments, investor profile)
│   ├── riskAssessment.js      The three risk questions, their points, and the score -> category rules (single source of truth)
│   ├── age.js                 Age in completed years from a date of birth (UTC)
│   ├── portfolioMetrics.js    Factual portfolio numbers: totals, returns, allocation, concentration (never invents missing values)
│   ├── portfolioAnalysisPrompt.js  What is sent to the AI (profile context, anonymous holdings) and the instructions (Gemini and Groq versions)
│   ├── portfolioAnalysisSchema.js  The strict JSON schema Groq must follow (every field required, nullable amounts and percentages)
│   ├── analysisFingerprint.js  SHA-256 fingerprint of the profile and investment inputs the analysis is based on (decides if the saved analysis is still valid)
│   └── analysisValidator.js   Checks the AI's JSON answer; defines what each percentage and amount means
├── scripts/
│   ├── groq-smoke.js          Optional real-API check: `npm run smoke:groq` (generic prompt, no user data)
│   ├── groq-analysis-smoke.js  Optional real-API check of the FULL analysis with a made-up investor: `npm run smoke:groq-analysis`
│   └── gemini-smoke.js        Optional real-API check: `npm run smoke:gemini` (generic prompt, no user data)
├── tests/
│   ├── api.test.js            Authentication and investment API tests against a separate test database
│   ├── investorProfileFields.test.js  Optional profile fields: validator, age helper, schema (no database)
│   ├── riskAssessment.test.js Risk scoring and categories (no database)
│   ├── geminiService.test.js  Gemini service tests with a MOCKED client (no internet, no key)
│   ├── geminiService.sdk.test.js  Same service with the real SDK against a local fake server (no internet, no key)
│   ├── portfolioMetrics.test.js  Metrics, prompt building and AI-response validation (no database)
│   ├── portfolioParity.test.js  Backend metrics compared with the frontend's portfolioCalculations.js
│   ├── groqService.test.js    Groq service and settings with a MOCKED fetch, including the json_validate_failed cases (no internet, no key)
│   ├── groqService.http.test.js  Same service over real HTTP against a local fake server (no internet, no key)
│   ├── portfolioAnalysisSchema.test.js  The strict JSON schema and the Groq prompt (no database)
│   ├── portfolioAnalysisGroq.test.js  Analysis endpoint with Groq: test database + MOCKED Groq
│   ├── analysisFingerprint.test.js  The fingerprint: what changes it and what must not (no database)
│   ├── analysisCache.test.js  Saved analysis: first request, hits, invalidation, expiry, Regenerate, failures, user isolation (test database + MOCKED Groq)
│   ├── analysisCacheLimits.test.js  Saved analysis: rate limit counts only generations, cache problems never break the analysis (test database + MOCKED Groq)
│   ├── requirementsHelpers.js  Shared helpers for the three requirements test files (not a test itself)
│   ├── requirementsUnits.test.js  "Based on Your Requirements": question cleaning, classifier and answer checks (no database, MOCKED Groq)
│   ├── requirementsAnalysis.test.js  The endpoint: scope check, injection, data used, failures, separation from the saved analysis (test database + MOCKED Groq)
│   ├── requirementsAnalysisLimits.test.js  The endpoint's rate limits (test database + MOCKED Groq)
│   └── portfolioAnalysis.test.js  Analysis endpoint tests: test database + MOCKED Gemini
├── .env.example               Template for your secret settings (safe to commit)
├── .gitignore                 Keeps .env and node_modules out of Git
└── package.json
```

---

## 3. Set up MongoDB Atlas (free)

1. Create an account at <https://www.mongodb.com/atlas> and create a free **M0** cluster.
2. **Database Access → Add New Database User.** Choose a username and a password. Write the password down.
   If it contains special characters such as `@ : / ?`, URL-encode them (or use letters and digits only).
3. **Network Access → Add IP Address.** For development choose *Add Current IP Address*.
   (Allowing `0.0.0.0/0` works too but is not recommended beyond experiments. If your IP changes, add it again.)
4. **Database → Connect → Drivers.** Copy the connection string. It looks like:
   `mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority`
5. Replace `<username>` and `<password>`, and add the database name before the `?`:
   `mongodb+srv://myuser:mypassword@cluster0.xxxxx.mongodb.net/finportfolio?retryWrites=true&w=majority`

MongoDB creates the `finportfolio` database and the `users` collection automatically the first time a user registers.

---

## 4. Configure the backend

```bash
cd backend
npm install
```

Create your private settings file (Windows PowerShell: `copy .env.example .env`):

```bash
cp .env.example .env
```

Generate a long random secret for signing tokens:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Open `backend/.env` and fill in `MONGO_URI` and `JWT_SECRET`:

| Variable | Required | Meaning |
|---|---|---|
| `PORT` | no (5000) | Port of the API |
| `MONGO_URI` | **yes** | Atlas connection string |
| `JWT_SECRET` | **yes** | Random secret (32+ characters) used to sign tokens. Never share or commit it |
| `JWT_EXPIRES_IN` | no (`7d`) | Token lifetime: `30m`, `12h`, `7d`... |
| `CLIENT_URL` | no (`http://localhost:5173`) | Exact address of the React app, used for CORS. No trailing slash |
| `COOKIE_SAME_SITE` | no (`lax`) | `lax`, `strict` or `none` (see section 9) |
| `COOKIE_SECURE` | no | `true` = HTTPS-only cookie. Default: `true` in production, `false` otherwise |
| `TRUST_PROXY` | no (`false`) | Set `true` when deployed behind a proxy/load balancer |
| `NODE_ENV` | no (`development`) | `production` hides error details and turns on secure cookies |
| `AI_PROVIDER` | no (`groq`) | Which provider answers the AI analysis: `groq` or `gemini`. Anything else stops the server from starting |
| `GROQ_API_KEY` | only for AI features with Groq | Your Groq key from https://console.groq.com/keys. Secret: only in your own `.env`. Without it the AI endpoints answer `NOT_CONFIGURED` |
| `GROQ_MODEL` | no (`openai/gpt-oss-20b`) | Groq model id. It must support Structured Outputs (see section 8c) |
| `GROQ_TIMEOUT_MS` | no (`30000`) | How long one Groq request may take, in milliseconds. Whole number from `1000` to `120000` |
| `GROQ_MAX_OUTPUT_TOKENS` | no (`5000`) | The most the model may write for one analysis, from `1000` to `32000`. gpt-oss models also spend it on hidden reasoning |
| `GROQ_REASONING_EFFORT` | no (`low`) | `low`, `medium` or `high`. Only sent to `openai/gpt-oss-*` models |
| `GEMINI_API_KEY` | only for AI features with Gemini | Your Google AI Studio key. Secret: only in your own `.env`. Without it the AI endpoints answer `NOT_CONFIGURED` |
| `GEMINI_MODEL` | only for AI features | Gemini model name (the example uses `gemini-3.8-flash`; check the current list, names change) |
| `GEMINI_TIMEOUT_MS` | no (`30000`) | How long one Gemini request may take, in milliseconds. Whole number from `1000` to `120000`; anything else stops the server from starting |
| `TEST_MONGO_URI` | for `npm test` only | A test database whose name ends in `_test` (see section 8b) |

If `MONGO_URI`, `JWT_SECRET` or a setting that is present but invalid is wrong, the server refuses to start and tells you exactly what to fix. A missing Groq or Gemini key is not an error: the rest of the app works and only the AI features are unavailable.

---

## 5. Run everything

Open **two terminals** in the project.

**Terminal 1: backend**
```bash
cd backend
npm run dev
```
You should see `MongoDB connected` and `FinPortfolio API running at http://localhost:5000`.
(`npm run dev` restarts automatically when you edit a file. `npm start` runs it once, without auto-restart.)

**Terminal 2: React frontend** (project root, not inside `backend/`)
```bash
npm run dev
```
Open the address Vite prints, normally <http://localhost:5173>.

The frontend finds the backend at `http://localhost:5000/api`. To change that, copy the root `.env.example` to
`.env` and edit `VITE_API_URL`, then restart `npm run dev`.

> Use `localhost` consistently. Opening the app at `127.0.0.1:5173` while `CLIENT_URL` says `localhost` makes
> the browser block requests (CORS) and cookies.

---

## 6. API endpoints

All responses are JSON. Errors look like `{ "message": "...", "errors": { "field": "..." } }`
(`errors` is only present for field problems). The AI analysis endpoint answers errors with
`{ "code": "...", "message": "...", "retryable": true|false }` (see section 8d).

| Method | Endpoint | Auth needed | Purpose |
|---|---|---|---|
| GET | `/api/health` | no | Server and database status |
| POST | `/api/auth/register` | no | Create an account and log in |
| POST | `/api/auth/login` | no | Log in |
| GET | `/api/auth/me` | **yes** (cookie) | Current user |
| POST | `/api/auth/logout` | no | Clear the login cookie |
| GET | `/api/investments` | **yes** | List the logged-in user's investments |
| POST | `/api/investments` | **yes** | Add an investment |
| GET | `/api/investments/:id` | **yes** | Get one investment |
| PATCH | `/api/investments/:id` | **yes** | Update an investment (send only the fields to change) |
| DELETE | `/api/investments/:id` | **yes** | Delete an investment |
| GET | `/api/investor-profile` | **yes** | The logged-in user's Investor Profile (`{ "profile": null }` until one is saved) |
| PUT | `/api/investor-profile` | **yes** | Create or update the Investor Profile (the server calculates the risk score and category) |
| POST | `/api/portfolio-analysis/profile-based` | **yes** | The AI analysis of the portfolio against the Investor Profile: the saved one when nothing changed, otherwise a new one (body `{ "regenerate": true }` always makes a new one) |

### `GET /api/health`
`200` when MongoDB is connected, `503` otherwise.
```json
{ "status": "ok", "database": "connected", "uptimeSeconds": 42, "timestamp": "2026-12-12T10:00:00.000Z" }
```

### `POST /api/auth/register`
```json
{ "name": "Asha Verma", "email": "asha@example.com", "password": "Passw0rd123" }
```
Rules: name required (max 80); valid email; password 8–72 characters with at least one letter and one number.
* `201` → `{ "user": { "id", "name", "email", "createdAt", "updatedAt" } }` and a login cookie is set
* `400` → validation errors per field
* `409` → email already registered

### `POST /api/auth/login`
```json
{ "email": "asha@example.com", "password": "Passw0rd123", "rememberMe": true }
```
* `200` → `{ "user": { ... } }` and a login cookie is set
  * `rememberMe: true` → cookie lasts as long as the token (7 days by default)
  * `rememberMe` missing/false → *session cookie*: the browser forgets it when closed
* `400` → missing/invalid fields
* `401` → `"Invalid email or password."` (the same message whether the email or the password was wrong)
* `429` → too many failed attempts (10 per 15 minutes per IP)

### `GET /api/auth/me`
* `200` → `{ "user": { ... } }`
* `401` → not logged in, or token expired/invalid

### `POST /api/auth/logout`
Always `200`. Clears the cookie.

The user object never contains the password or its hash.

### Investments (all require the login cookie, otherwise `401`)

**The owner is never taken from the request.** The server uses the user from the login cookie, and every
query includes `user: <that user>`. If you ask for another person's investment you get `404`, exactly as if
it did not exist. Any `user` or `_id` field you send is ignored.

**Investment model** (collection `investments`):

| Field | Type | Rules |
|---|---|---|
| `user` | ObjectId → User | Set by the server (never returned in responses) |
| `assetName` | string | Required, trimmed, max 100 characters |
| `assetType` | string | Required: `Stocks`, `Bonds`, `Mutual Funds`, `Fixed Deposits` or `Real Estate` |
| `investedAmount` | number (₹) | Required, greater than 0, at most 2 decimals, max ₹1,00,00,00,00,000 |
| `currentValue` | number (₹) | Required, 0 or more, at most 2 decimals. **You enter and update it manually** |
| `investmentDate` | date | Required, sent as `"YYYY-MM-DD"`, real calendar date, not in the future (one day of tolerance for time zones) |
| `quantity` | number | Optional, greater than 0, at most 4 decimals |
| `notes` | string | Optional, max 500 characters |
| `createdAt`, `updatedAt` | date | Added automatically |

A user can store up to 500 investments.

**`POST /api/investments`** example body:
```json
{
  "assetName": "HDFC Bank",
  "assetType": "Stocks",
  "investedAmount": 100000,
  "currentValue": 125000,
  "investmentDate": "2026-01-15",
  "quantity": 50,
  "notes": "Long-term holding"
}
```
* `201` → `{ "investment": { "id", "assetName", ..., "createdAt", "updatedAt" } }`
* `400` → `{ "message": "...", "errors": { "investedAmount": "Invested amount must be greater than 0." } }`

**`GET /api/investments`** → `200 { "investments": [ ... ] }`, newest investment date first.

**`GET /api/investments/:id`** → `200 { "investment": { ... } }`

**`PATCH /api/investments/:id`** → send only what changes, for example `{ "currentValue": 130000 }`.
Send `null` for `quantity` or `notes` to clear them. `200 { "investment": { ... } }`

**`DELETE /api/investments/:id`** → `200 { "message": "Investment deleted.", "id": "..." }`

Other responses: `400` for a malformed id (`"Invalid investment ID."`) or an empty/invalid update,
`404` when the investment does not exist or belongs to someone else.

### Investor Profile (requires the login cookie, otherwise `401`)

One profile per user, always the logged-in user's own: no id appears in the URL and none is read from the request.

**`GET /api/investor-profile`** → `200 { "profile": { ... } }`, or `200 { "profile": null }` while none exists.

**`PUT /api/investor-profile`** creates the profile (`201`) or replaces its answers (`200`). Example body:
```json
{
  "investmentGoal": "Wealth Creation",
  "riskAssessmentAnswers": { "lossReaction": "stay_invested", "investingPriority": "balance", "comfortableDecline": "10_to_20" },
  "investmentHorizonYears": 15,
  "liquidityNeeds": "Medium",
  "investmentExperience": "Beginner",
  "dateOfBirth": "1999-03-17",
  "retirementAge": 60,
  "monthlyInvestmentCapacity": 20000
}
```
* **Required:** `investmentGoal` (`Wealth Creation`, `Capital Preservation`, `Regular Income`, `Retirement Planning`,
  `Saving for a Major Purchase`), the three `riskAssessmentAnswers`, `investmentHorizonYears` (whole number, 1 to 50),
  `liquidityNeeds` (`High`/`Medium`/`Low`) and `investmentExperience` (`Beginner`/`Intermediate`/`Experienced`).
* **Optional:** `dateOfBirth` (`YYYY-MM-DD`, a real past date, 1900 or later), `retirementAge` (whole number 1 to 100; must be
  greater than the current age when a date of birth is known) and `monthlyInvestmentCapacity` (₹, 0 or more, at most 2 decimals).
  Leave a key out to keep the saved value; send `null` or `""` to clear it.
* **Calculated by the server, never accepted from the request:** `riskScore` (0 to 8) and `riskTolerance`
  (0-2 Conservative, 3-5 Moderate, 6-8 Aggressive). The response also contains `id`, `createdAt` and `updatedAt`.
* `400` → `{ "message": "...", "errors": { "field": "..." } }`

### Profile-based portfolio analysis (requires the login cookie)

`POST /api/portfolio-analysis/profile-based` needs no body (optional: `{ "regenerate": true }`). Details, the saved-analysis
rules, the response shape and the error codes are in section 8d.

### Requirements-based portfolio analysis (requires the login cookie)

`POST /api/portfolio-analysis/requirements-based` with `{ "question": "..." }`. Details are in section 8e.

---

## 7. How authentication and cookies work (step by step)

1. **Register/login succeeds** → `generateToken()` signs `{ sub: <user id> }` with `JWT_SECRET`, valid for
   `JWT_EXPIRES_IN`. `setAuthCookie()` sends it as `Set-Cookie: finportfolio_token=...` with these flags:
   * `HttpOnly`: JavaScript cannot read it.
   * `SameSite=Lax`: not sent on most cross-site requests.
   * `Secure`: only over HTTPS (automatic in production).
   * `Path=/` and an expiry (`Max-Age`) when "Remember me" is used.
2. **Protected request** → the browser attaches the cookie (the frontend sets `credentials: 'include'` on every
   `fetch`). `cookie-parser` reads it, `protect` verifies the signature and expiry, loads the user from MongoDB
   and puts it in `req.user`.
3. **Logout** → the server replies with an already-expired cookie of the same name and path, so the browser deletes it.
4. **React side** → `AuthProvider` calls `/api/auth/me` on load. `ProtectedRoute` and `PublicOnlyRoute`
   decide which pages a visitor may see.

---

## 8. Test with Postman

Postman keeps cookies for you (like a browser), so you can follow the whole flow.

1. Start the backend (`npm run dev` inside `backend/`).
2. **Health:** `GET http://localhost:5000/api/health` → `200` and `"database": "connected"`.
3. **Register:** `POST http://localhost:5000/api/auth/register` → *Body* → *raw* → *JSON*:
   ```json
   { "name": "Test User", "email": "test@example.com", "password": "Passw0rd123" }
   ```
   Expect `201`. Click **Cookies** under the response: `finportfolio_token` is stored (HttpOnly).
4. **Current user:** `GET http://localhost:5000/api/auth/me` → `200` with your user (Postman sends the cookie automatically).
5. **Logout:** `POST http://localhost:5000/api/auth/logout` → `200`.
6. `GET /api/auth/me` again → `401` (the cookie is gone).
7. **Login:** `POST http://localhost:5000/api/auth/login`:
   ```json
   { "email": "test@example.com", "password": "Passw0rd123", "rememberMe": true }
   ```
   → `200`, cookie set again.
8. Try the failures: a wrong password (`401`), registering the same email again (`409`), a short password (`400`).

Prefer the terminal? `-c` saves the cookie jar and `-b` sends it:
```bash
curl -i -c jar.txt -X POST http://localhost:5000/api/auth/register -H "Content-Type: application/json" -d '{"name":"Test User","email":"test@example.com","password":"Passw0rd123"}'
curl -i -b jar.txt http://localhost:5000/api/auth/me
curl -i -b jar.txt -c jar.txt -X POST http://localhost:5000/api/auth/logout
```

To see the stored data: Atlas → **Browse Collections** → `finportfolio` → `users`. The `password` field is a long
string starting with `$2b$12$`, which is the bcrypt hash.

---

## 8b. Run the automated tests

Some tests (`api.test.js`, `portfolioAnalysis.test.js`) start the real API and use a real MongoDB database. They create
throw-away users and delete them afterwards. **Use a separate test database, never your real one.**

1. Choose a database name that ends in `_test`. You can use the same Atlas cluster, just change the name in the string:
   `mongodb+srv://myuser:mypassword@cluster0.xxxxx.mongodb.net/finportfolio_test?retryWrites=true&w=majority`
2. Add it to `backend/.env`:
   ```
   TEST_MONGO_URI=mongodb+srv://myuser:mypassword@cluster0.xxxxx.mongodb.net/finportfolio_test?retryWrites=true&w=majority
   ```
3. Run:
   ```bash
   cd backend
   npm test
   ```
The tests refuse to run if the database name does not end in `_test`. Each file uses its own test e-mail domain, so
files running at the same time never delete each other's users.

| Test file | Needs the database? | What it covers |
|---|---|---|
| `api.test.js` | yes | Registration and login, the 401 on every investment endpoint, investment CRUD and validation, users being unable to touch each other's data, the 500-investment limit |
| `portfolioAnalysis.test.js` | yes | The analysis endpoint with a **mocked** Gemini: success, login required, user isolation, missing profile, empty portfolio, every failure mode, privacy, rate limit, cancellation |
| `portfolioAnalysisGroq.test.js` | yes | The same endpoint with a **mocked** Groq: the unchanged response contract, null amounts staying null, validation of the AI's answer, every Groq failure (timeout, 429, 5xx, 401/404, 413, schema mismatch, empty, refusal), no secrets in responses or logs, no retry, no fallback to Gemini, cancellation. Also the regression for the missing `timeHorizon`: a 15-year profile saved again after retaking the risk assessment, six recommendations, and Groq's `json_validate_failed` answer |
| `requirementsUnits.test.js`, `requirementsAnalysis.test.js`, `requirementsAnalysisLimits.test.js` | partly | "Based on Your Requirements" with a **mocked** Groq (the classifier is scripted, so these test what the application does with each decision, not how well the real model judges): question validation, accepted and rejected questions (rejected ones generate nothing), prompt-injection handling, mixed questions, each user's own data only, no profile, malformed classifier/answer output failing closed, Groq failures, no secrets in responses, no cache or new collection, the saved profile-based analysis never touched, and both rate limits (rejected questions count) |
| `analysisCache.test.js`, `analysisCacheLimits.test.js` | yes | The saved analysis with a **mocked** Groq: the first request generates and saves; an identical request is answered from the saved copy with no AI call; profile, date of birth, retirement age, capacity and every investment change invalidate it; reordering investments and editing names or notes do not; expiry; Regenerate bypasses it; failed generations never overwrite it; users are isolated; saved answers use no rate-limit quota and forced regenerations stay limited; a database problem in the cache never breaks the analysis |
| `analysisFingerprint.test.js` | no | The fingerprint: same inputs and any investment order give the same value; every relevant field changes it; ids, timestamps, names, notes and quantity do not |
| `investorProfileFields.test.js`, `riskAssessment.test.js`, `portfolioMetrics.test.js`, `portfolioParity.test.js` | no | Validators, risk scoring, portfolio metrics, prompt building, AI-answer validation, and agreement with the frontend's calculations |
| `geminiService.test.js`, `geminiService.sdk.test.js` | no | The Gemini service with a mocked client, and with the real SDK against a local fake server |
| `groqService.test.js`, `groqService.http.test.js`, `portfolioAnalysisSchema.test.js` | no | The Groq settings and service with a mocked `fetch` and over real HTTP against a local fake server; the strict JSON schema and the Groq prompt |

No test needs a Groq or Gemini key or the internet, and none calls Groq or Google.

The frontend has its own tests (portfolio maths and Investor Profile validation): run `npm test` in the project root.

---

## 8c. The Groq AI service (the default provider: setup and checks)

`services/groqService.js` is the one place that talks to Groq's chat completions API
(`POST https://api.groq.com/openai/v1/chat/completions`). It uses Node's built-in `fetch`, so there is **no extra
package**. (Groq's own SDK retries failed requests by itself. This feature must make exactly one attempt per
click, so the plain request is used.) It contains no investor or portfolio logic.

1. Create an API key at https://console.groq.com/keys.
2. Add these to your own `backend/.env` (never to `.env.example`, never to Git, never to the frontend):
   ```
   AI_PROVIDER=groq
   GROQ_API_KEY=your-key-here
   GROQ_MODEL=openai/gpt-oss-20b
   # optional
   # GROQ_TIMEOUT_MS=30000
   # GROQ_MAX_OUTPUT_TOKENS=5000
   # GROQ_REASONING_EFFORT=low
   ```
   Restart the backend after editing `.env`. Model ids change: check https://console.groq.com/docs/models, and use a
   model that supports **Structured Outputs** (https://console.groq.com/docs/structured-outputs). At the time of
   writing `openai/gpt-oss-20b` and `openai/gpt-oss-120b` support the strict mode this project uses.
3. The app still starts without a key. The AI endpoint then answers `NOT_CONFIGURED`.

How the analysis uses Groq:

* The answer's shape is enforced with a **strict JSON schema** (`utils/portfolioAnalysisSchema.js`): every field is
  required, nothing else is allowed, and `suggestedAmount`, `suggestedPercentage`, `timeHorizon` and the monthly
  `amount` / `percentage` may be `null`. The prompt tells the model to use `null` (never `0`) for "unknown".
* The schema only shapes the answer. **The backend still validates every answer** (`utils/analysisValidator.js`):
  allowed words, ranges, target percentages adding up to at most 100, monthly amounts within the recorded capacity,
  and no monthly amounts when no capacity is recorded. An unusable answer is `ANALYSIS_INVALID` (502).
* One request per analysis: no retries, no caching, no fallback to Gemini. If Groq is down the user sees the error
  and can press the button again.
* Groq errors map onto the same codes as before: 401/403 `AUTH_FAILED`, 404 or a retired model `MODEL_NOT_FOUND`,
  429 `RATE_LIMITED`, timeouts `TIMEOUT`, 5xx or no connection `UNAVAILABLE`, an empty answer `EMPTY_RESPONSE`, a
  refusal `BLOCKED`, Groq's "generated JSON does not match the schema" `ANALYSIS_INVALID`, and any other rejected
  request (including 413 "request too large") `REQUEST_REJECTED`. The key, the prompt, the answer and investor data
  are never logged or returned.

**Limits to know about.** Groq limits requests and tokens per minute and per day for each model and account, and
the free tier is small (check https://console.groq.com/docs/rate-limits and your own limits page). One analysis sends
a few thousand tokens and may write up to `GROQ_MAX_OUTPUT_TOKENS`. If you see `REQUEST_REJECTED` with
`HTTP 413` in the server log, or frequent `RATE_LIMITED`, lower `GROQ_MAX_OUTPUT_TOKENS` or `GROQ_REASONING_EFFORT`,
wait, or move to a higher tier. `gpt-oss` models are reasoning models: if the answer comes back empty or cut off
(`EMPTY_RESPONSE` / `ANALYSIS_INVALID`), raise `GROQ_MAX_OUTPUT_TOKENS` or use `GROQ_REASONING_EFFORT=low`.

Checks:
* `npm test` runs the Groq tests with a mocked `fetch` and a fake local server. They never call Groq.
* `npm run smoke:groq` makes one REAL Groq call (one generic sentence, no user data).
* `npm run smoke:groq-analysis` makes one REAL call with the full analysis prompt and the strict schema, for a
  made-up investor (Aggressive, 15-year horizon, five made-up holdings). It prints, for every recommendation,
  whether `timeHorizon` is present. Run it a few times by hand to judge how reliable your model and account are.

**If the analysis fails with `ANALYSIS_INVALID` and the server log says `json_validate_failed`.** Groq checks the
model's answer against the schema on its own servers and answers HTTP 400 when the model left a required key out (for
example `missing properties: 'timeHorizon'`) or did not finish the JSON (`Failed to generate JSON`). The log line now
ends with a content-free description of the rejected answer:

| The log says | What happened | What to try |
|---|---|---|
| `Rejected output: N characters, complete valid JSON, K recommendations.` | The model finished but broke the schema (a missing key) | Press the button again (nothing is retried automatically). Set `GROQ_REASONING_EFFORT=medium`, or try `GROQ_MODEL=openai/gpt-oss-120b` |
| `Rejected output: N characters, NOT valid JSON (probably cut off).` | The model ran out of output tokens (its hidden reasoning also uses them) | Raise `GROQ_MAX_OUTPUT_TOKENS`, or keep `GROQ_REASONING_EFFORT=low` |
| `Rejected output: empty.` | The model wrote nothing usable | Same as above |

Why `timeHorizon` can go missing, and what is done about it: the profile's `investmentHorizonYears` (your input, always
sent correctly) is not the same thing as each recommendation's `timeHorizon` (a short phrase the AI writes). The schema
requires the key on every recommendation (it may be `null`), and the prompt now says what it means, lists it before
the long text fields, and demands all eight keys on every recommendation. If an answer ever arrives without it, the
validator returns the property as `null` (never an invented value), so the frontend always receives it. A key that
Groq itself rejects cannot be repaired by the backend: the answer never reaches it.

**Token budget.** The Groq instructions are about 1,600 tokens and one analysis sends roughly 2,500 to 3,300 tokens in
total for a small portfolio (more for a big one). The answer is limited to 5 observations, 5 recommendations and 5 monthly
allocations. If your account has a small per-minute token limit and the log shows `HTTP 413 ... Requested N`, lower
`GROQ_MAX_OUTPUT_TOKENS` (for example `4000`).

To go back to Gemini, set `AI_PROVIDER=gemini` (and the `GEMINI_*` settings, section 8c-2) and restart.

---

## 8c-2. The Gemini AI service (setup and checks)

`services/geminiService.js` is the one place that talks to Google's Gemini API (through the official
`@google/genai` package). Later AI features call it; it contains no investor or portfolio logic itself.
**It needs Node 22 or newer** (check with `node -v`).

1. Create an API key in Google AI Studio (https://aistudio.google.com/apikey).
2. Add these to your own `backend/.env` (never to `.env.example`, never to Git, never to the frontend):
   ```
   GEMINI_API_KEY=your-key-here
   GEMINI_MODEL=gemini-3.8-flash
   # optional, in milliseconds: a whole number from 1000 to 120000 (default 30000 when the line is absent)
   # GEMINI_TIMEOUT_MS=30000
   ```
   A value outside that range (or not a whole number) stops the server from starting, with a message saying so.
   A single call can also set its own limit with the `timeoutMs` option of `generateText()`.
   Model names change and old ones are retired, so check https://ai.google.dev/gemini-api/docs/models.
3. The app still starts without these. The AI service then answers with a `NOT_CONFIGURED` error.

How to use it from other backend code:
```js
import { geminiService, GeminiError } from '../services/geminiService.js'
const { text } = await geminiService.generateText('Your prompt', { systemInstruction: 'Optional rules' })
```
Failures throw a `GeminiError` with a `code` (`NOT_CONFIGURED`, `AUTH_FAILED`, `MODEL_NOT_FOUND`,
`RATE_LIMITED`, `TIMEOUT`, `UNAVAILABLE`, `BLOCKED`, `EMPTY_RESPONSE`, ...), a user-safe `message`, a suggested
`httpStatus` and a `retryable` flag. Log `error.detail` and `error.hint` on the server only.

Checks:
* `npm test` runs the Gemini tests with a mocked client and a fake local server. They never call Google.
* `npm run smoke:gemini` is the only thing that makes a REAL call (one generic sentence, no user data).

---

## 8d. Profile-based AI portfolio analysis (backend only)

`POST /api/portfolio-analysis/profile-based` (login required, no body needed). It loads the logged-in
user's Investor Profile and investments, calculates factual metrics on the server, asks the AI provider (Groq by default, see section 8c; Gemini with `AI_PROVIDER=gemini`) to assess how well the portfolio fits the profile, validates the JSON answer
and returns it. Nothing is bought, sold or changed, and your profile and investments are never modified. The only thing
saved is the analysis itself (next section).

### Saved analysis (cache)

So that opening the page again does not pay for another AI call, the latest **successful** analysis of each user is saved in
MongoDB (collection `analysiscaches`, one document per user, no extra service needed).

```
open the page  ->  load profile + investments  ->  fingerprint (SHA-256)
   same fingerprint and younger than 24 hours?  yes -> return the saved analysis (no AI call, no quota used)
                                                no  -> rate limit -> AI -> validate -> save -> return
"Regenerate Analysis" (body { "regenerate": true })  ->  skips the check, always generates, then saves
```

* **What the fingerprint contains** (only what the analysis really reads): risk tolerance and score, goal, investment
  horizon, liquidity needs, experience, date of birth, retirement age, monthly capacity, and for each investment its asset
  type, invested amount, current value and date. The investments are sorted first, so their order does not matter.
* **What it ignores:** database ids and `createdAt` / `updatedAt`, an investment's name, quantity and notes, and the raw risk
  answers (only the score and tolerance calculated from them count).
* **When a saved analysis is NOT used:** any change to the fields above (add, edit or delete an investment, change the profile),
  more than 24 hours since it was generated, or `regenerate: true`. Nothing is generated in the background after a change:
  the new analysis is made the next time the user asks for it.
* **Failures:** a failed, cut-off or invalid AI answer is never saved. A failed regeneration leaves the previous saved analysis
  untouched, and a changed profile whose generation fails returns the error, never the outdated analysis.
* **Users are isolated:** the entry is looked up by the logged-in user's id, taken from the login cookie, never from the request.
* **Rate limit:** only real generations count towards the 10 per 15 minutes. Saved answers are free, and they can still be
  opened when the quota is used up. Forced regenerations are counted.
* **Where it came from:** the response body is identical either way. The response header `X-Analysis-Source` is `cache` or
  `generated` (visible in the browser's developer tools, Network tab). `generatedAt` is when the analysis was originally made.
* **If the database has a problem with the cache,** the analysis is simply generated as before (the problem is logged by name only).
* **Limits worth knowing:** switching `AI_PROVIDER` or the model does not invalidate a saved analysis (use Regenerate). The age and
  "months held" in the analysis are as of the day it was generated, which the 24-hour lifetime keeps current enough.

Response sections:

* `facts`: numbers calculated by the backend (the AI cannot change them). `facts.portfolio` says when a figure is
  unavailable (`null` plus a note in `unavailable`) and whether the valuation is complete.
* `analysis`: the AI's answer after validation (`summary`, `profileAlignment`, `observations`, `recommendations`,
  `monthlyContributionPlan`, `missingInformation`).
* `definitions`: what each percentage and amount in `analysis` means (written by us, not by the AI):
  * `recommendations[].suggestedPercentage` is a **target allocation**: the share of the **whole portfolio** (by current
    value) an asset class would have after the change. Targets of different classes add up to at most 100.
  * `recommendations[].suggestedAmount` is a **one-time** amount to add to (increase, consider) or take out of (decrease)
    that asset class. It is never a monthly figure. A decrease cannot exceed what is held in that class. `maintain`, `review`
    and `overall` recommendations have no amount, and `overall` has no percentage either.
  * `monthlyContributionPlan.allocations[].amount` is rupees to invest **every month**, within the recorded monthly
    capacity (and `null` when none is recorded). `.percentage` is the share of the **monthly contribution**, adding up to at most 100.
* `disclaimer`, `generatedAt` and `meta` (`model`, `latencyMs`).

Privacy: the AI provider receives profile choices, the age (not the date of birth), the monthly capacity, the metrics and
anonymous holdings. It never receives your name, e-mail, ids, date of birth, investment names or notes.

Errors come back as `{ code, message, retryable }`: `PROFILE_REQUIRED` (409), `ANALYSIS_INVALID` (502, the AI's answer
was unusable), `TIMEOUT` (504), `RATE_LIMITED` (429), `UNAVAILABLE` (503), `BLOCKED` (422), `EMPTY_RESPONSE` (502),
`AUTH_FAILED` (502), `MODEL_NOT_FOUND` (502), `NOT_CONFIGURED` (503). There are no automatic retries.
Each logged-in user may generate 10 analyses per 15 minutes (saved analyses are not counted). If the browser disconnects, the AI request is cancelled and nothing is saved.

The default time limit is 30 seconds (`GROQ_TIMEOUT_MS` or `GEMINI_TIMEOUT_MS`). If analyses return `TIMEOUT`,
raise it, for example to `60000`. The response format is the same whichever provider answered; only `meta.model` differs.

---

## 8e. Requirements-based portfolio analysis ("Based on Your Requirements")

The user types ONE free-text financial question and gets ONE answer. It is not a chat: nothing is remembered between
questions, and nothing is saved or cached (so it can never overwrite the saved profile-based analysis, and the same
question asked twice is answered twice).

`POST /api/portfolio-analysis/requirements-based`, body `{ "question": "..." }`. Needs the login cookie. The user is
found from the cookie only; any user id in the body is ignored.

The steps, in order (`routes/portfolioAnalysisRoutes.js`):

1. `validateQuestion`: the question must be text, not empty after cleaning, and at most 1000 characters (`400`, code
   `INVALID_QUESTION`). No AI call, no quota used.
2. `requirementsCheckLimiter`: 30 per user per 15 minutes. It counts EVERY question that reaches the next step, rejected
   ones included, so repeating unrelated questions cannot get around the limits.
3. `checkRelevance`: a small, separate Groq request (strict JSON schema, temperature 0) that only decides whether the
   question is about finance. It never answers. Not finance: `422` with `{ code: "OUT_OF_SCOPE", message }` (a fixed
   sentence), and nothing more is generated. If the check fails or its answer is unusable the question is NOT accepted
   (`502`/`503`...). For a mixed question it returns only the financial part.
4. `requirementsGenerationLimiter`: 10 per user per 15 minutes, counting only questions that go on to a full answer.
   These counters are separate from the profile-based analysis, so one mode never uses up the other's allowance.
5. `answerQuestion`: loads THIS user's investor profile (may not exist) and investments, and makes the answer with a second
   Groq request. The model can also answer "not_financial", which gives the same `422`.

Why a classifier and not a keyword list: "What happens if I stop working at 50?" is retirement planning and has no
finance word. The classifier judges the meaning. The question reaches the model only as a JSON-encoded string inside a
data block, never in the system instructions, and the instructions say text inside it is never obeyed (prompt injection).

Response (`200`): `{ generatedAt, question, answeredQuestion, partiallyAnswered, context: { profileAvailable, investmentCount }, analysis }`
where `analysis` is `{ title, summary, sections: [{ heading, body, points }], assumptions, missingInformation }`.
The sections depend on the question (a simple educational question may have none). Text only: the page never treats it as HTML.
`answeredQuestion` is set only when `partiallyAnswered` is true. There is no disclaimer, model name or timing.

Privacy and facts: the model receives the same anonymous data as the profile-based analysis (profile choices, the age
instead of the date of birth, the monthly capacity, the metrics calculated here and anonymous holdings; never names,
e-mail, ids, investment names or notes). With no profile it receives `investorProfile: null` and is told not to guess.

This feature always uses Groq (`GROQ_API_KEY`, `GROQ_MODEL`), whatever `AI_PROVIDER` says. Errors are the same as in 8d,
plus `INVALID_QUESTION` (400) and `OUT_OF_SCOPE` (422). To see how the REAL model judges scope run
`npm run smoke:groq-requirements` (about 20 small requests and one larger one, made-up investor, needs your key).

---

## 9. Deploying the frontend and backend on different domains

Locally, `localhost:5173` and `localhost:5000` count as the *same site*, so `SameSite=Lax` works. If you deploy,
for example, the frontend at `https://app.example.com` and the API at `https://api.otherhost.com`, the browser
treats them as different sites and Lax cookies are not sent. Then:

1. Serve **both over HTTPS**.
2. Backend environment: `NODE_ENV=production`, `COOKIE_SAME_SITE=none`, `COOKIE_SECURE=true`,
   `CLIENT_URL=https://app.example.com` (exact origin), `TRUST_PROXY=true` (if the host uses a proxy).
3. Frontend build: `VITE_API_URL=https://api.otherhost.com/api`.
4. Be aware that `SameSite=None` weakens built-in protection against CSRF (forged requests from other sites).
   Add CSRF protection (for example a CSRF token) before going live. If you can, host both under one domain
   (`app.example.com` and `api.example.com` are the *same site*) and keep `COOKIE_SAME_SITE=lax`.

---

## 10. Security features included

* bcrypt password hashing (12 rounds), hash never returned and hidden from queries by default
* JWT in an HttpOnly cookie (nothing in `localStorage`), signature algorithm pinned to HS256
* CORS restricted to `CLIENT_URL` with credentials
* Helmet security headers, 10 KB request body limit
* Rate limiting: 10 failed logins / 15 min, 20 sign-ups / hour, 300 API calls / 15 min per IP, and 10 AI analyses / 15 min per logged-in user
* Server-side validation; only strings are accepted, which blocks NoSQL operator injection
* A unique index on `email`, so duplicates are impossible even for simultaneous requests
* Generic login error; errors in production never reveal stack traces
* AI: the Groq and Gemini keys stay on the server and are stripped from errors; prompts, answers and investor data are never logged; investor identity details are never sent to the AI provider

Not included yet (planned for later milestones): password reset by email, email verification,
account lockout, CSRF tokens, a shared rate-limit store for multiple servers.

---

## 11. Troubleshooting

| Problem | Likely cause and fix |
|---|---|
| `MONGO_URI is missing` / `JWT_SECRET is missing` | `backend/.env` does not exist or is empty. Copy `.env.example` and fill it in |
| `Could not reach the MongoDB server` | Atlas **Network Access** does not include your current IP |
| `rejected the username or password` | Wrong database user/password, or special characters not URL-encoded |
| Browser console shows a CORS error | `CLIENT_URL` does not exactly match the address in the browser bar (`localhost` vs `127.0.0.1`, port, `http` vs `https`) |
| Login works but refreshing logs you out | The cookie is not being saved: check `credentials: 'include'`, CORS and the `localhost` consistency above |
| `429 Too many ...` | Rate limit reached. Wait, or restart the backend (counters live in memory) |
| `Port 5000 is already in use` | Another program uses it. Change `PORT` in `backend/.env` (and `VITE_API_URL` in the frontend) |
| AI answers `NOT_CONFIGURED` | The key of the chosen provider is missing in `backend/.env`: `GROQ_API_KEY` (default provider) or `GEMINI_API_KEY` with `AI_PROVIDER=gemini` (restart the server after editing it) |
| AI answers `MODEL_NOT_FOUND` / `AUTH_FAILED` | The model name is retired or misspelled, or the key is wrong. Check the model list and your key in the Groq console (or Google AI Studio) |
| AI answers `TIMEOUT` | Raise `GROQ_TIMEOUT_MS` or `GEMINI_TIMEOUT_MS` (maximum `120000`) |
| AI answers `RATE_LIMITED` or `REQUEST_REJECTED` (server log says HTTP 413) | Groq's per-minute or daily token limit for your account. Wait, lower `GROQ_MAX_OUTPUT_TOKENS`, or check https://console.groq.com/docs/rate-limits |
| AI answers `EMPTY_RESPONSE` or `ANALYSIS_INVALID` with Groq | The server log tells you which: see the table in section 8c ("If the analysis fails with `ANALYSIS_INVALID`"). A cut-off answer needs a higher `GROQ_MAX_OUTPUT_TOKENS` or `GROQ_REASONING_EFFORT=low`; a complete answer with a missing key is a model mistake: press the button again, or try `GROQ_REASONING_EFFORT=medium` |
| Server refuses to start: `AI_PROVIDER must be one of` | Use `groq` or `gemini` |
| `npm install` warns about the Node version | The Gemini SDK needs Node 22 or newer (`node -v`) |
| A red `401` line for `/auth/me` in the browser console when logged out | Normal: it is how the app learns you are not logged in |
