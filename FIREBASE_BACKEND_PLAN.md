# Mudabbir Ledger - Firebase Database and Backend Plan

## 1. What the codebase currently does

`mudabbir-ledger` is an Angular 22 standalone PWA.

- [src/app/components/shell/app-shell.component.ts](src/app/components/shell/app-shell.component.ts) provides the desktop/mobile shell, month selector, PWA controls, and clear-data action.
- [src/app/models/ledger.models.ts](src/app/models/ledger.models.ts) defines all party, inventory, order, payment, wastage, expense, and analytics types.
- [src/app/services/mock-ledger.service.ts](src/app/services/mock-ledger.service.ts) contains the application's current business logic.
- [src/app/data/ledger-seed.data.ts](src/app/data/ledger-seed.data.ts) contains the archived October-December 2026 sample dataset.
- All application state is stored in browser `localStorage` under `LEDGER_STORAGE_KEY`.
- There is currently no authentication, server-side validation, Firebase integration, or HTTP backend.
- The UI already has the required screens for dashboard, inventory, orders, collections, wastage, and analytics.
- The PWA service worker is prepared for static-host deployment.

The current service also contains important invariants that must move into backend transactions:

- Exactly one source party is allowed.
- One bag equals 25 kg.
- Money is represented in integer paise.
- Wastage is represented in integer grams.
- A client order cannot exceed available physical stock.
- Inventory and order payments cannot exceed the target balance.
- Batch inventory/order changes must be atomic.
- Bag returns increase physical stock.
- Source wastage reduces source payable.
- Client wastage can reduce linked order totals and can create overpayment credit.
- Party deletion is blocked while linked inventory, orders, or wastage remain.

## 2. Recommended Firebase architecture

Use **Firebase Authentication + Cloud Firestore** for the database and Angular integration. Use **Firebase Hosting** for the PWA.

For the custom API, use an Express-style Node.js API hosted with **Cloud Functions for Firebase**. Use the Firebase Admin SDK for server-only transactions.

Recommended migration target:

```text
Angular PWA
  -> Firebase Authentication
  -> Firebase Hosting
  -> /api/* (Cloud Functions HTTPS API)
  -> Cloud Firestore

Angular PWA may also subscribe directly to Firestore collections
only for read-only dashboard views and only with security rules.
```

Do not expose Admin SDK credentials to Angular. The browser receives only the normal Firebase web configuration and a Firebase ID token.

## 3. Firestore and free-tier planning

Firestore is the better fit than Realtime Database because the data uses documents, compound queries, transactions, and strong data integrity.

Before Cloud Functions deployment, determine whether this service is within the Firebase Spark plan. A Spark project can normally host the Angular PWA and use Firestore/Auth directly. It is not possible to rely on all custom backend/API functions remaining free because Firebase/Google Cloud function service requirements and quotas can change and Cloud Functions deployment commonly requires a billing account.

Plan in two tiers:

1. **Spark-compatible core:** Firebase Hosting, Authentication, and direct Firestore reads/writes protected by rules.
2. **Server API/automation:** Cloud Functions or Cloud Run. Upgrade to a billing plan if the function/API path is required. Set a Google Cloud budget and enforce Function concurrency, memory, region, and daily limits.

To stay cost-efficient:

- Keep one regional Express Cloud Function or one Cloud Run service rather than creating many functions.
- Use Firestore transactions for mutations.
- Add server-computed monthly summary documents and read summaries instead of recalculating all business records in the browser.
- Use pagination for every list endpoint.
- Cache static PWA bundles in Firebase Hosting.
- Keep Firestore listeners limited to the selected month and product queries.
- Do not store large blobs in Firestore; add Firebase Storage only if documents or images are later required.

## 4. Single-user data model

This application has one owner account. The owner Firebase Auth UID is configured in the backend and Firestore rules. Do not create user registration or workspace invitation flows.

The recommended top-level shape is:

```text
ledger/{ownerUid}
  name
  sourcePartyId
  currency
  bagSizeKg
  createdAt
  updatedAt

ledger/{ownerUid}/parties/{partyId}
ledger/{ownerUid}/inventoryEntries/{inventoryId}
ledger/{ownerUid}/clientOrders/{orderId}
ledger/{ownerUid}/payments/{paymentId}
ledger/{ownerUid}/wastageEntries/{wastageId}
ledger/{ownerUid}/expenses/{expenseId}
ledger/{ownerUid}/monthlySummaries/{YYYY-MM}
ledger/{ownerUid}/idempotency/{operationId}
```

This fixed path makes Firestore rules simple and prevents any other account from reading or writing ledger documents.

### 4.1 Ledger settings

| Field | Type | Required | Notes |
|---|---|---:|---|
| `name` | string | Yes | Business name |
| `sourcePartyId` | string or null | No | Enforced as one source by server transactions |
| `currency` | string | Yes | Fixed `INR` |
| `bagSizeKg` | number | Yes | Fixed `25` |
| `createdAt` | timestamp | Yes | Server timestamp |
| `updatedAt` | timestamp | Yes | Server timestamp |

### 4.2 Party

Existing type: `Party`.

| Field | Type | Required | Notes |
|---|---|---:|---|
| `id` | string | Yes | Document ID |
| `name` | string | Yes | Trimmed, non-empty |
| `type` | enum | Yes | `SOURCE` or `CLIENT` |
| `phone` | string or null | No | |
| `location` | string or null | No | |
| `notes` | string or null | No | |
| `createdAt` | timestamp | Yes | |
| `updatedAt` | timestamp | Yes | |

Invariant: no more than one `SOURCE` in the ledger.

### 4.3 Inventory entry

Existing type: `InventoryEntry`.

| Field | Type | Required | Notes |
|---|---|---:|---|
| `date` | string | Yes | `YYYY-MM-DD` |
| `monthKey` | string | Yes | `YYYY-MM` |
| `sourceId` | string | Yes | Reference to source party |
| `productType` | enum | Yes | Rasi/Sanna Medium/Medium/Best Rasi/Goli |
| `bags` | integer | Yes | `>= 1` |
| `kg` | integer | Yes | Denormalized `bags * 25` |
| `ratePerKgPaise` | integer | Yes | `> 0` |
| `totalAmountPaise` | integer | Yes | `bags * 25 * ratePerKgPaise` |
| `paymentMode` | enum | Yes | `FULL_PAYMENT` or `PARTIAL_PAYMENT` |
| `paidAmountPaise` | integer | Yes | `>= 0` |
| `balanceDuePaise` | integer | Yes | Total minus paid |
| `notes` | string or null | No | |
| `createdAt` | timestamp | Yes | |
| `updatedAt` | timestamp | Yes | |

### 4.4 Client order

Existing type: `ClientOrder`.

| Field | Type | Required | Notes |
|---|---|---:|---|
| `date` | string | Yes | `YYYY-MM-DD` |
| `monthKey` | string | Yes | `YYYY-MM` |
| `clientId` | string | Yes | Reference to client party |
| `productType` | enum | Yes | |
| `bags` | integer | Yes | Current bags |
| `originalBags` | integer | Yes | Bags originally sold |
| `kg` | integer | Yes | `bags * 25` |
| `ratePerKgPaise` | integer | Yes | `> 0` |
| `grossAmountPaise` | integer | Yes | `bags * 25 * ratePerKgPaise` |
| `wastageDeductionPaise` | integer | No | Deduction applied to order |
| `totalAmountPaise` | integer | Yes | Max 0, gross minus wastage |
| `paymentMode` | enum | Yes | |
| `paidAmountPaise` | integer | Yes | |
| `balanceDuePaise` | integer | Yes | |
| `overpaymentPaise` | integer | Yes | |
| `notes` | string or null | No | |
| `createdAt` | timestamp | Yes | |
| `updatedAt` | timestamp | Yes | |
| `lastEditedAt` | timestamp or null | No | |

### 4.5 Payment

Existing type: `PaymentRecord`.

| Field | Type | Required | Notes |
|---|---|---:|---|
| `date` | string | Yes | `YYYY-MM-DD` |
| `monthKey` | string | Yes | `YYYY-MM` |
| `targetType` | enum | Yes | `INVENTORY` or `ORDER` |
| `targetId` | string | Yes | Inventory or order document ID |
| `partyId` | string | Yes | Source or client |
| `amountPaise` | integer | Yes | `> 0` |
| `notes` | string or null | No | |
| `createdAt` | timestamp | Yes | |

### 4.6 Wastage entry

Existing type: `WastageEntry`.

| Field | Type | Required | Notes |
|---|---|---:|---|
| `date` | string | Yes | |
| `monthKey` | string | Yes | |
| `clientId` | string | Yes | |
| `productType` | enum or null | No | |
| `orderId` | string or null | No | |
| `wastageGrams` | integer | Yes | `> 0` |
| `clientRatePerKgPaise` | integer or null | No | |
| `clientDeductionAmountPaise` | integer | Yes | |
| `status` | enum | Yes | `PENDING_SOURCE_RATE` or `DEDUCTED` |
| `sourceSaleRatePerKgPaise` | integer or null | No | |
| `deductionAmountPaise` | integer | Yes | Source-side deduction |
| `settledDate` | string or null | No | |
| `notes` | string or null | No | |
| `createdAt` | timestamp | Yes | |
| `updatedAt` | timestamp | Yes | |

### 4.7 Expense

Existing type: `ExpenseEntry`.

| Field | Type | Required | Notes |
|---|---|---:|---|
| `date` | string | Yes | |
| `monthKey` | string | Yes | |
| `category` | enum | Yes | `PETROL`, `LABOUR`, `MISCELLANEOUS` |
| `amountPaise` | integer | Yes | `> 0` |
| `clientId` | string or null | No | `null` means general expense |
| `createdAt` | timestamp | Yes | |
| `updatedAt` | timestamp | Yes | |

### 4.8 Monthly summary

Create/update a summary document for analytics and the month filter. Keep it server-maintained.

| Field | Type | Notes |
|---|---|---|
| `inventoryCostPaise` | integer | |
| `inventoryPaidPaise` | integer | |
| `inventoryBags` | integer | |
| `salesRevenuePaise` | integer | |
| `salesBags` | integer | |
| `collectionsPaise` | integer | |
| `wastageGrams` | integer | |
| `wastageDeductionPaise` | integer | |
| `expensesPaise` | integer | |
| `updatedAt` | timestamp | |

The summary is optional for the first migration. It is recommended before adding large historical datasets.

## 5. API endpoints

Use `Authorization: Bearer <Firebase-ID-Token>` for every endpoint. The API must verify that the authenticated Firebase UID equals the configured owner UID. The backend must reject every other account.

Base path: `/api`.

### Authentication and ledger settings

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/auth/login` | Optional API wrapper for email/password login; normally use Firebase Auth SDK directly |
| `POST` | `/auth/password-reset` | Send Firebase password-reset email |
| `POST` | `/auth/logout` | Revoke local session and clear the 72-hour session marker |
| `POST` | `/ledger/bootstrap` | Owner-only initial ledger setup |
| `GET` | `/ledger` | Return ledger settings |
| `PATCH` | `/ledger` | Update business name or ledger settings |

### Parties

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/parties?type=SOURCE&cursor=&limit=` | List parties |
| `POST` | `/parties` | Create party |
| `PATCH` | `/parties/:partyId` | Edit party |
| `DELETE` | `/parties/:partyId` | Delete only when no linked records exist |

### Inventory

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/inventory?month=&cursor=&limit=` | Paginated inventory entries |
| `GET` | `/inventory/stock` | Stock by product type and remaining-cost estimate |
| `POST` | `/inventory` | Create one inventory entry |
| `POST` | `/inventory/batch` | Atomically create a same-date batch of product lines |
| `PATCH` | `/inventory/batch/:date/:sourceId` | Atomically edit a same-date inventory batch |
| `DELETE` | `/inventory/:inventoryId` | Delete entry only if stock state permits |
| `POST` | `/inventory/:inventoryId/payments` | Record/allocate a source payment |
| `POST` | `/inventory/payments/batch` | Allocate a payment across a date batch |

Add a preview endpoint for UI validation:

| `POST` | `/inventory/batch/preview-edit` | Preview stock impact before commit |

### Orders

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/orders?month=&date=&clientId=&productType=&status=&cursor=&limit=` | Paginated orders |
| `GET` | `/orders/:orderId` | Order detail |
| `POST` | `/orders` | Create one order |
| `POST` | `/orders/batch` | Atomically create same-date/multi-product order lines |
| `POST` | `/orders/:orderId/payments` | Record a payment |
| `POST` | `/collections` | Allocate one collection across open client orders |
| `PATCH` | `/orders/:orderId/bags` | Return/change bags and recompute totals |
| `PATCH` | `/orders/batch/:clientId/:date/bags` | Edit a same-client/same-date order group |
| `DELETE` | `/orders/:orderId` | Delete and return stock atomically |
| `DELETE` | `/orders/batch/:groupKey` | Delete a group atomically |

Add preview endpoints:

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/orders/:orderId/bags/preview` | Preview bag return and balance impact |
| `POST` | `/orders/batch/bags/preview` | Preview grouped bag edits |

### Wastage

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/wastage?month=&status=&clientId=&cursor=&limit=` | List wastage |
| `POST` | `/wastage` | Log wastage and apply optional client/source rates |
| `PATCH` | `/wastage/:wastageId/source-rate` | Set source resale rate and source deduction |
| `DELETE` | `/wastage/:wastageId` | Delete only if linked balances can be safely reversed |

### Expenses

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/expenses?month=&category=&clientId=&cursor=&limit=` | List expenses |
| `POST` | `/expenses` | Create expense |
| `PATCH` | `/expenses/:expenseId` | Update amount or client attribution |
| `DELETE` | `/expenses/:expenseId` | Delete expense |

### Analytics and operations

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/analytics/dashboard?scope=today|month|total&month=` | Dashboard KPIs |
| `GET` | `/analytics/products?month=` | Product sales/stock/profit analytics |
| `GET` | `/analytics/monthly?from=&to=` | Monthly financial trends |
| `GET` | `/analytics/clients?month=` | Client sales and collection analytics |
| `GET` | `/analytics/expenses?month=` | Expense analytics |
| `GET` | `/export?month=&format=csv` | Optional CSV export |
| `POST` | `/operations/clear` | Owner-only destructive reset |
| `POST` | `/operations/seed-sample` | Development-only sample-data import |

## 6. Request examples

Create inventory batch:

```json
POST /api/inventory/batch
Authorization: Bearer <Firebase-ID-Token>
Idempotency-Key: inv-2026-12-24-001

{
  "date": "2026-12-24",
  "sourceId": "src-1",
  "paymentMode": "PARTIAL_PAYMENT",
  "paidAmountPaise": 2500000,
  "notes": "December stock",
  "items": [
    { "productType": "Rasi", "bags": 20, "ratePerKgPaise": 5200 },
    { "productType": "Medium", "bags": 10, "ratePerKgPaise": 5000 }
  ]
}
```

Create order batch:

```json
POST /api/orders/batch
Authorization: Bearer <Firebase-ID-Token>
Idempotency-Key: ord-2026-12-24-001

{
  "date": "2026-12-24",
  "clientId": "cli-1",
  "paymentMode": "PARTIAL_PAYMENT",
  "paidAmountPaise": 100000,
  "items": [
    { "productType": "Rasi", "bags": 5, "ratePerKgPaise": 6000 }
  ]
}
```

Standard success response:

```json
{
  "ok": true,
  "data": {},
  "requestId": "generated-request-id"
}
```

Standard error response:

```json
{
  "ok": false,
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Insufficient Rasi stock.",
    "details": { "availableBags": 4, "requestedBags": 5 }
  }
}
```

Use HTTP 400 for validation, 401 for no/invalid token, 403 for a non-owner account, 404 for missing ledger records, 409 for stock or invariant conflicts, and 500 only for unexpected server failures.

## 7. Transaction and consistency rules

Every mutation must:

1. Verify Firebase Authentication.
2. Verify that the Firebase UID equals the configured owner UID.
3. Validate integer fields and enum values.
4. Use an `Idempotency-Key` record for create operations.
5. Read and write Firestore within one transaction where balances/stock change together.
6. Recalculate balance due and overpayment values from totals, never trust the browser.
7. Update monthly summary fields or enqueue a retryable aggregation update.
8. Return the authoritative document state.

Stock must be recalculated from inventory and live order bags inside the transaction. Do not maintain one mutable stock counter unless all mutations are executed through the API. A server-side `stock/{productType}` document can improve reads, but the source-of-truth formulas should remain enforceable.

Group edits must preserve enough stock to cover the new requested bags, including returned bags from the same edit.

Wastage must be applied in a deterministic order to order lines, and source deduction must not be applied twice.

## 8. Firebase project setup - step by step

The following setup supports a Spark-compatible database and static hosting. Add Cloud Functions only if custom APIs are needed.

### Step 1: Create Google and Firebase projects

1. Open Firebase Console.
2. Create a project with a unique project ID.
3. Disable unnecessary Google Analytics for the smallest setup, or enable it only if required.
4. Record:
   - Project ID
   - Project display name
   - Default region, for example `asia-south1` for India

### Step 2: Register the Angular web app

1. In Firebase Console, open **Project settings > Your apps**.
2. Add a Web app.
3. Use the app name `mudabbir-ledger`.
4. Copy the Firebase web configuration.
5. Do not place service-account private keys in this Angular app.

### Step 3: Install Firebase CLI and initialize

Run this from the repository root:

```powershell
npm install -g firebase-tools
firebase login
firebase init
```

Select:

- Firestore
- Hosting
- Authentication setup
- Functions only if the custom API is being implemented
- Emulators

Use an existing Firebase project.

Set the Hosting public directory to:

```text
dist/mudabbir-ledger/browser
```

Set the Angular SPA rewrite to `index.html`.

The generated `firebase.json` should resemble:

```json
{
  "hosting": {
    "public": "dist/mudabbir-ledger/browser",
    "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
    "rewrites": [
      { "source": "/api/**", "function": "api" },
      { "source": "**", "destination": "/index.html" }
    ],
    "headers": [
      {
        "source": "/sw.js",
        "headers": [
          { "key": "Cache-Control", "value": "no-cache, no-store, must-revalidate" }
        ]
      }
    ]
  },
  "functions": {
    "source": "functions"
  },
  "firestore": {
    "rules": "firestore.rules",
    "indexes": "firestore.indexes.json"
  }
}
```

If no API rewrite is available on the current plan, host the frontend only and use direct Firestore until custom Functions deployment is enabled.

### Step 4: Enable Authentication

1. Open **Authentication > Sign-in method**.
2. Enable **Email/Password**.
3. Create exactly one Firebase Auth user for the business account.
4. Use a strong password and store the credentials outside source control.
5. Disable sign-up in the Angular UI. Do not expose `createUserWithEmailAndPassword`.
6. Configure **Password reset** and add the approved production domain to Firebase Authorized Domains.
7. Optionally customize the password-reset email template and sender identity.

Use these Firebase Auth SDK flows:

```ts
await signInWithEmailAndPassword(auth, email, password);
await sendPasswordResetEmail(auth, email);
await sendEmailVerification(auth.currentUser);
await signOut(auth);
```

For password reset, configure `continueUrl` only after adding and testing the callback page/domain.

### Step 4A: Enforce a 72-hour login session

Firebase tokens normally refresh and may remain valid until revoked. Implement an application-level login-start timestamp as well:

```text
sessionLoginStartedAt = Date.now()
sessionExpiresAt = sessionLoginStartedAt + (72 * 60 * 60 * 1000)
```

On every app startup and on a timer while the PWA is open:

1. Read `sessionExpiresAt` from browser storage.
2. Call `signOut(auth)` and clear the marker if the timestamp is missing or expired.
3. Redirect expired users to the login screen.
4. Reset the timestamp only on a successful email/password login.
5. Do not extend the timestamp on page refresh or normal activity.

Use Firebase `browserLocalPersistence` if the login must survive closing/reopening the PWA. The application timestamp will enforce logout at 72 hours. Use `browserSessionPersistence` instead if the session should disappear when the browser tab/window closes, although this conflicts with "keep session alive" across a PWA restart.

For stronger server/database enforcement than a browser timer:

- Add a Cloud Function or Cloud Run login-session endpoint.
- Set a Firebase Auth custom claim `sessionExpiresAt`.
- Force a token refresh after login.
- Check `request.auth.token.sessionExpiresAt` in API middleware and Firestore rules.
- A custom claim requires server/Admin SDK configuration and may require a billing-enabled project.

Do not rely on Firebase Auth's normal token refresh alone for the 72-hour limit. Add the timestamp check to both the Angular guard and backend/API verification.

### Step 5: Create Firestore

1. Open **Firestore Database**.
2. Create database.
3. Select **Native mode**.
4. Select region `asia-south1` if latency is acceptable for the business location.
5. Start in production mode, not test mode.

### Step 6: Add Angular Firebase configuration

Install packages:

```powershell
npm install firebase @angular/fire
```

Create `src/environments/environment.ts` and `environment.prod.ts` with only the Firebase web config. Do not add an Admin SDK key.

Initialize providers in `app.config.ts` using `provideFirebaseApp`, `provideAuth`, and `provideFirestore`.

The first migration can use direct Firestore reads. Mutating actions should call Cloud Functions so all totals, stock, and balances remain authoritative.

### Step 7: Create the ledger authentication service

Replace `MockLedgerService` persistence gradually:

1. Create `LedgerApiService` for authenticated HTTP calls.
2. Keep `MockLedgerService` only as an offline/test adapter.
3. Add an Angular route guard that requires Firebase Authentication and an unexpired login timestamp.
4. Bootstrap the fixed `ledger/{ownerUid}` document after login.
5. Load the owner's parties, inventory, orders, payments, wastage, and expenses.
6. Subscribe to Firestore collections only for read-heavy screens.
7. Remove `localStorage` ledger persistence once migration is complete. A separate session timestamp may remain in browser storage.

### Step 8: Define Firestore indexes

Create indexes for common queries:

- inventory: `monthKey ASC`, `date DESC`
- orders: `monthKey ASC`, `date DESC`, `clientId ASC`
- payments: `targetType ASC`, `date DESC`
- wastage: `monthKey ASC`, `status ASC`, `date DESC`
- expenses: `monthKey ASC`, `category ASC`, `date DESC`

Use index suggestions in Firebase Console to avoid unnecessary compound indexes.

### Step 9: Add Firestore security rules

The single-owner rule pattern is:

```text
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    function isOwner() {
      return request.auth != null
        && request.auth.uid == 'REPLACE_WITH_OWNER_UID';
    }

    function isActiveSession() {
      return isOwner()
        && request.auth.token.sessionExpiresAt != null
        && request.auth.token.sessionExpiresAt > request.time.toMillis();
    }

    match /ledger/{ownerUid}/{document=**} {
      allow read, create, update, delete:
        if isOwner() && ownerUid == 'REPLACE_WITH_OWNER_UID';
    }
  }
}
```

For a base implementation that uses no custom claims, replace `isActiveSession` and enforce the 72-hour limit in the Angular guard and API middleware. For stronger enforcement, remove direct Firestore writes and keep `isActiveSession` in the rules. Keep direct client writes disabled in the initial server-mutated design, with only the Admin SDK mutating ledger collections.

Before production:

- Add explicit field validation.
- Deny unauthenticated requests.
- Test owner access, expired-session access, and foreign-user access.
- Use Firebase Emulator rules tests.

### Step 10: Implement Cloud Functions

```powershell
mkdir functions
cd functions
npm init -y
npm install firebase-admin firebase-functions express cors zod
npm install -D typescript @types/node @types/express
```

Create an Express app and export one function:

```ts
export const api = onRequest({ region: 'asia-south1' }, app);
```

For v2 functions, confirm Node.js runtime support before selecting a runtime. Keep CORS restricted to the Hosting domain and enforce the Firebase ID token on every route.

Add:

- Zod or another schema validator.
- Firestore transactions.
- Idempotency documents.
- Structured logs.
- Central error handler.
- Rate limiting through Cloud Armor or provider-level controls when traffic grows.

### Step 11: Connect Hosting to the API

Set the Firebase Hosting rewrite to:

```json
{ "source": "/api/**", "function": "api" }
```

In Angular, use the same-origin `/api` URL to avoid CORS and simplify the PWA.

### Step 12: Run locally

```powershell
npm install
npm run build
firebase emulators:start
```

Open the emulator UI and test:

1. Email/password login
2. Password reset
3. 72-hour logout
4. Owner ledger bootstrap
5. Inventory batch
6. Order batch
7. Stock availability
8. Source/client payments
9. Wastage deductions
10. Bag returns
11. Expenses
12. Analytics

### Step 13: Deploy

Deploy Hosting and database rules first:

```powershell
npm run build
firebase deploy --only firestore:rules,firestore:indexes,hosting
```

If billing is enabled and Cloud Functions are ready:

```powershell
firebase deploy --only functions:api
firebase deploy
```

Then open:

```text
https://<project-id>.web.app
https://<project-id>.firebaseapp.com
```

Optionally connect a custom domain in Firebase Hosting.

### Step 14: Set production limits

1. Create a Google Cloud budget alert at a low INR threshold.
2. Set `run.googleapis.com`/Function concurrency limits based on expected traffic.
3. Limit storage and memory for the API function.
4. Set max instances.
5. Enable audit logs and monitoring.
6. Add alerts for 4xx/5xx rates and Firestore usage.
7. Schedule Firestore export backups if data loss protection is required; export storage is separately billable.
8. Review Firebase quotas monthly.

## 9. Recommended implementation sequence

1. Create the one owner Firebase email/password account.
2. Add login, password reset, logout, and the 72-hour session guard.
3. Bootstrap the fixed owner ledger document.
4. Move Firestore schemas into typed Angular models.
5. Replace `localStorage` ledger hydration with Firestore/API reads.
6. Implement party and expense CRUD.
7. Implement inventory batches and source payments.
8. Implement order batches and client collections.
9. Implement bag edits and atomic stock returns.
10. Implement wastage and source deductions.
11. Add server-maintained monthly summaries.
12. Add analytics endpoints backed by summaries.
13. Add emulator and API integration tests.
14. Deploy rules, Hosting, and the API.

## 10. Test cases to implement

The existing Vitest suite already covers many business cases. Port these assertions to both transactions and API integration tests:

- Empty ledger returns zero stock and zero payables.
- Seed data loads 5 parties, 120 purchased bags, 79 ordered bags, and 41 stock bags.
- Editing an order from 4 bags to 1 returns 3 bags to stock.
- Applying a 310 paise/kg wastage rate updates net source payable correctly.
- A source payment cannot exceed balance due.
- A client payment cannot exceed balance due.
- Batch operations commit atomically.
- Duplicate API requests with the same idempotency key do not create duplicates.
- The source party cannot be deleted while inventory is linked.
- A second source party cannot be created.
- Deleting a client with orders or wastage is blocked.
- Bag edits never allow negative stock.
- Wastage deductions cannot be applied twice.
- A second Firebase user cannot read or mutate the owner ledger.
- An expired 72-hour session cannot call the API or use Firestore.
- Password reset creates a usable new password and invalidates stale app sessions.

## 11. Direct SDK versus custom API

For the smallest/lowest-cost release, Firestore direct SDK is sufficient if every write is mirrored by strict security rules and transaction-capable client code. However, the current code performs complex stock, payment, and order group calculations. Those calculations should not remain only in Angular for a production ledger.

Recommended split:

- Angular/Firestore: reads and real-time UI updates.
- Cloud Function transactions: create/edit/delete inventory and orders, payments, wastage, and data reset.
- Firestore rules: fixed single-owner isolation and optional session-expiry enforcement.

