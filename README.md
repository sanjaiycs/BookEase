# BookEase — Multi-Tenant Appointment Booking SaaS

BookEase is a full-stack, multi-tenant appointment booking SaaS built for salons, clinics, gyms, and consultants. Each business receives an isolated tenant workspace, customizable public booking page (`/book/<slug>`), concurrency-safe scheduling engine, Razorpay checkout integration, and branded transactional email notifications.

## Architecture & Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4 (Light & Dark themes), Lucide icons, Recharts analytics
- **Backend**: Express + TypeScript (`server.ts`) with Zod validation, multi-tenant authorization guards, and rate limiting
- **Database**: PostgreSQL (Cloud SQL) with **Drizzle ORM** (`src/db/schema.ts`) — 18 normalized relational tables with foreign keys, indexes, unique constraints, and `business_id` tenant isolation
- **Authentication**: Firebase Authentication (Google Sign-In) + scrypt-hashed email/password accounts with HMAC-SHA256 Bearer tokens held strictly in memory
- **Payments**: Razorpay Orders API with server-side HMAC-SHA256 payment & webhook signature verification (runs in clearly labeled Sandbox mode when credentials are unset)
- **Transactional Emails**: Resend API with branded HTML templates for confirmation, cancellation, rescheduling, reminders, payment confirmation, and payment failure (persisted in Sandbox Outbox when `RESEND_API_KEY` is unset)

## Demo Accounts (Seeded Automatically)

All seeded demo accounts use password `BookEase@2026` (Google Sign-In is also active):

| Role | Email | Workspace |
| --- | --- | --- |
| Super Admin | `admin@bookease.app` | `/admin` |
| Business Admin | `owner@urbansalon.in` | `/dashboard` & `/book/urban-salon` |
| Business Admin | `dr.arjun@meridianclinic.in` | `/dashboard` & `/book/meridian-clinic` |
| Customer | `priya.sharma@example.com` | `/customer` |

## Environment Configuration

Configure optional production credentials in your runtime environment (see `.env.example`):

- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` — enables live Razorpay Orders and webhook verification at `POST /api/public/payments/razorpay/webhook`
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL` — enables live email delivery via Resend
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` — optional media uploads

PostgreSQL runtime variables (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`) are injected automatically by the Cloud SQL environment.

## Scripts & Verification

```bash
# Run development server (Express + Vite middleware on port 3000)
npm run dev

# Build production bundle
npm run build

# Run TypeScript type check
npm run lint

# Run unit tests (scheduling engine, Razorpay HMAC, auth, plan quotas)
npx --yes tsx --test src/lib/scheduling.test.ts src/lib/security.test.ts

# Manually seed demo data if needed
npx tsx src/db/seed.ts
```
