# FinPortfolio Backend

The Express + MongoDB API for FinPortfolio. This milestone covers **real user accounts and login**:
registration, login, "who am I?", logout and a health check. Portfolio data comes in a later milestone.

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
│   ├── env.js                 Reads .env once, exposes `config`, and checks the settings are sensible
│   └── db.js                  Connects to MongoDB with Mongoose and explains connection failures clearly
├── models/
│   ├── User.js                User schema; hashes the password before saving; comparePassword(); hides the hash
│   └── Investment.js          Investment schema (owner, name, type, amounts, date...) and the five asset types
├── controllers/
│   ├── authController.js      register, login, me, logout: the actual logic of each endpoint
│   └── investmentController.js  list, create, read, update, delete investments (always scoped to the logged-in user)
├── routes/
│   ├── authRoutes.js          Connects URLs (/register, /login...) to controllers and middleware
│   └── investmentRoutes.js    Investment URLs; every one requires login; rejects malformed ids
├── services/
│   └── geminiService.js       Reusable Gemini (Google AI) client: prompt in, text out, errors turned into GeminiError codes
├── scripts/
│   └── gemini-smoke.js        Optional real-API check: `npm run smoke:gemini` (generic prompt, no user data)
├── tests/
│   ├── api.test.js            Automated API tests (run with `npm test`) against a separate test database
│   ├── geminiService.test.js  Gemini service tests with a MOCKED client (no internet, no key)
│   └── geminiService.sdk.test.js  Same service with the real SDK against a local fake server (no internet, no key)
├── middleware/
│   ├── authMiddleware.js      `protect`: verifies the cookie's JWT and loads the user for protected routes
│   ├── rateLimiter.js         Limits login/sign-up attempts per IP address
│   └── errorHandler.js        404 handler + one central place that turns errors into JSON responses
├── utils/
│   ├── generateToken.js       Creates the JWT and sets/clears the auth cookie
│   └── validators.js          Server-side checks and cleaning of incoming data (auth and investments)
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

If something is missing or wrong, the server refuses to start and tells you exactly what to fix.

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
(`errors` is only present for field problems).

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

The tests start the real API and use a real MongoDB database. They create two throw-away users and
delete them afterwards. **Use a separate test database, never your real one.**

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
The tests refuse to run if the database name does not end in `_test`. They cover registration and login, the
401 on every investment endpoint, creating/listing/reading/updating/deleting investments, input validation,
users being unable to read, edit or delete each other's investments, and the 500-investment limit.

The frontend has its own small test for the portfolio maths: run `npm test` in the project root.

---

## 8c. The Gemini AI service (setup and checks)

`services/geminiService.js` is the one place that talks to Google's Gemini API (through the official
`@google/genai` package). Later AI features call it; it contains no investor or portfolio logic itself.
**It needs Node 22 or newer** (check with `node -v`).

1. Create an API key in Google AI Studio (https://aistudio.google.com/apikey).
2. Add these to your own `backend/.env` (never to `.env.example`, never to Git, never to the frontend):
   ```
   GEMINI_API_KEY=your-key-here
   GEMINI_MODEL=gemini-3.8-flash
   # optional, milliseconds (1000-120000, default 30000):
   # GEMINI_TIMEOUT_MS=30000
   ```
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
* Rate limiting: 10 failed logins / 15 min, 20 sign-ups / hour, 300 API calls / 15 min per IP
* Server-side validation; only strings are accepted, which blocks NoSQL operator injection
* A unique index on `email`, so duplicates are impossible even for simultaneous requests
* Generic login error; errors in production never reveal stack traces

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
| A red `401` line for `/auth/me` in the browser console when logged out | Normal: it is how the app learns you are not logged in |
