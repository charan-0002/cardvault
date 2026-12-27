# CardVault

A private, personal-use Progressive Web Application (PWA) for scanning physical business cards, extracting contact details inside the browser using OCR (`tesseract.js` & lazy-loaded `PaddleOCR.js`), exchanging your own visiting card on WhatsApp, and syncing contacts + compressed card images securely with **Supabase** (free tier).

## Key Features

- **Dot-Matrix Hands Landing Hero:** Calm off-white `#f7f7f5` full-viewport landing screen with live animated canvas hands (with offline bundled WebP fallback) and rainbow-underglow **`Scan a card`** CTA.
- **Browser-Side OCR:** Enhanced **Tesseract.js** (auto-upscale, grayscale, contrast, denoise, PSM modes, symbol cleanup) + lazy-loaded **PaddleOCR.js** (WASM) + **Run Both** side-by-side comparison.
- **Smart Local Field Parser (`fieldParser.ts`):** Regex + keyword extraction for name, designation, company, industry, mobile/office phone, email, website, social links, PIN code, and address.
- **Optional Selective AI (`llmService.ts`):** Disabled by default; supports local Ollama or local Groq proxy (`npm run proxy`) sending only filtered non-contact lines after preview & confirmation.
- **Two-Way WhatsApp Business Card Exchange:** **My Card** screen with live monochrome card preview, PNG/VCF downloads, native Web Share API, and prefilled `wa.me` messages using the recipient's first name.
- **Supabase Cloud Sync (Personal Access):**
  - PostgreSQL `public.contacts` table storing extracted details and image paths (never Base64!).
  - Private `visiting-cards` Storage bucket with temporary signed URLs.
  - WebP image compression (~100–300 KB) **after** OCR completes.
  - Email + password login only (public signup disabled).
  - Row Level Security (`auth.uid() = user_id`) on both PostgreSQL and Storage.
  - One-time **"Import Existing Contacts to Supabase"** migration from IndexedDB (never deletes local records).

## Quick Start

```bash
npm install
npm run dev
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local Vite dev server (`http://localhost:5173`) |
| `npm run dev:mobile` | Dev server accessible on phone over same Wi-Fi |
| `npm run proxy` | Optional local Groq proxy (`127.0.0.1:3001`) reading `GROQ_API_KEY` from `.env.local` |
| `npm run build` | Type-check (`tsc --noEmit`) + production build (`dist/`) |
| `npm test` | Run unit tests (`fieldParser`, `duplicateService`, `exportService`, `llmService`, `myCardService`) |

## Step-by-Step Supabase Setup (Free Tier)

1. **Create account:** Go to https://supabase.com and sign up on the **Free** plan.
2. **Create project:** Click **New Project**, name it `cardvault`, set a strong database password (save it securely, never put it in frontend code), and pick region **`ap-south-1` (Mumbai)** near India.
3. **Create database table + RLS:** Open **SQL Editor → New Query**, paste the entire contents of [`supabase/schema.sql`](./supabase/schema.sql), and click **Run**.
4. **Create private Storage bucket + policies:** Open **SQL Editor → New Query**, paste [`supabase/storage-policies.sql`](./supabase/storage-policies.sql), and click **Run**. Confirm bucket **`visiting-cards`** shows **Private**.
5. **Disable public signup & create your personal account:**
   - Go to **Authentication → Providers → Email** → keep Email enabled.
   - Go to **Authentication → Sign In / Providers (or Auth Settings)** → **disable "Allow new users to sign up"**.
   - Go to **Authentication → Users → Add user → Create new user** with your own email & password (check **Auto Confirm User**).
6. **Find your Project URL & Publishable Key:** Go to **Project Settings → API** (or **Data API / API Keys**). Copy:
   - **Project URL** (`https://xxxx.supabase.co`)
   - **Publishable / `anon` key** *(NEVER copy `service_role` or any secret key into frontend code!)*
7. **Connect CardVault:** Copy `.env.example` to `.env.local` (already gitignored) and fill in:
   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
   ```
   Restart `npm run dev` (or `npm run dev:mobile`). CardVault will now require sign-in and store all new contacts and compressed card images in Supabase.
8. **Import old local contacts (if any):** After signing in, open **Settings → Cloud Vault (Supabase)** and click **Import Existing Contacts to Supabase**. Your original IndexedDB data remains untouched until you remove it manually.

> **Before Supabase env vars are set:** CardVault continues working cleanly in local IndexedDB mode so nothing breaks.

## How Images Are Linked to Contact Records

Every saved contact gets a unique UUID (`contact.id`). Its images are compressed to WebP **after** OCR and uploaded to:

```text
visiting-cards/
  <user_uuid>/
    <contact_uuid>/
      front.webp
      back.webp
```

Only the **storage path** (e.g., `<user_uuid>/<contact_uuid>/front.webp`) is saved in PostgreSQL (`contacts.front_image_path` / `contacts.back_image_path`). History loads text rows only; images are fetched via temporary 1-hour **signed URLs** only when you open a contact's details.

## Key Supabase Modules

- [`src/services/supabaseClient.ts`](./src/services/supabaseClient.ts) — Initializes Supabase SDK with safe `VITE_*` publishable vars.
- [`src/services/authService.ts`](./src/services/authService.ts) — Personal email/password login, session persistence, logout.
- [`src/services/imageCompression.ts`](./src/services/imageCompression.ts) — Browser Canvas WebP compression (~100–300 KB, JPEG fallback).
- [`src/services/imageStorageService.ts`](./src/services/imageStorageService.ts) — Private bucket upload, signed URL generation, deletion.
- [`src/services/contactService.ts`](./src/services/contactService.ts) — Full CRUD with orphan image rollback and safe image replacement.
- [`src/services/migrationService.ts`](./src/services/migrationService.ts) — One-time IndexedDB → Supabase import with duplicate skip.
- [`src/components/Login.tsx`](./src/components/Login.tsx) — Clean personal Sign In screen (no public signup).

## Security Notes

- **Never** expose `service_role`, `GROQ_API_KEY`, or database passwords in `src/`, `VITE_*` variables, or Git.
- Local `.env.local` is ignored by `.gitignore`.
- Knowing a contact UUID or image path does **not** grant access without an authenticated session matching `auth.uid()`.
