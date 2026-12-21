# IAIT Website (iaitorg.info)

Website for the **Ideal Association of Informatics & Technology (IAIT)**, Ideal School & College, Dhaka.

Production site: **https://iaitorg.info**, hosted on **SiteChai cPanel**. Static multi-page site built with Vite. Content is archived from the original IAIT site and baked into the pages from JSON data by `scripts/inject-content.mjs`.

## Development

```bash
npm install
npm run content   # regenerate page sections from data/*.json
npm run dev       # local dev server
npm run build     # production build to dist/
npm run preview   # preview the build
```

Copy `.env.example` to `.env.local` and add the Supabase values to run accounts locally. For production, set the same variables in `.env.local` before you run `npm run build`; Vite bakes public `VITE_` values into `dist/`, which you upload to cPanel. Never commit real keys, and never put a `service_role` key in frontend code or Vite env vars.

## Accounts setup (Supabase)

The accounts system uses Supabase Auth, Postgres (with Row Level Security), and a private Storage bucket. The static site calls Supabase directly with the public anon key. Creating an account joins IAIT: there is no application or approval flow.

### 1. Create the Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. Open **Project Settings → API** and copy the **Project URL** and the **anon / publishable key**.
3. Add them to `.env.local`. Use the same file when you build for production (the values are baked into `dist/`):

```bash
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
VITE_TURNSTILE_SITE_KEY=<optional-turnstile-site-key>
```

Only variables prefixed with `VITE_` are exposed to the browser. Rebuild after changing them.

### 2. Run the migration

Open **SQL Editor** in the Supabase dashboard and run the full contents of these files, in order:

```text
supabase/migrations/0001_accounts.sql
supabase/migrations/0002_self_delete.sql
supabase/migrations/0003_hardening.sql
```

The files are ordered and safe to re-run. They create:

- `public.profiles` table with constraints for branches (`Motijheel`, `Banasree`, `Mugda`), class range `3–10`, roll stored as text, interests from the 8 disciplines, role (`member`, `admin`), and status (`active`, `alumni`, `suspended`).
- `handle_new_user()` trigger on `auth.users` that creates the profile from `raw_user_meta_data` at signup.
- Email sync trigger so `profiles.email` follows `auth.users.email`. Non-admins cannot change `profiles.email` directly; the trigger uses a transaction-local flag to allow the sync.
- `is_admin()` (active admins only) and triggers that stop non-admins from changing `role`, `status`, or `email` and protect the last active admin.
- RLS policies: members read/update only their own row; admins read/update all rows; no client INSERT or DELETE policy. Admin deletions go through `admin_delete_member()`; members delete their own account through `delete_my_account()`.
- `admin_delete_member(target uuid)` RPC for admin deletion (deletes the `auth.users` row, which cascades to `profiles`; it blocks deleting yourself or the last active admin).
- `delete_my_account()` RPC (in `0002_self_delete.sql`) for member self-deletion. The account page asks for the current password and a typed `DELETE` confirmation before calling it, and blocks the last active admin from deleting themselves.
- Private Storage bucket `avatars` (not public, max 2 MB, `image/jpeg`, `image/png`, `image/webp` only) and owner-or-admin policies on `storage.objects` limited to the exact path `{user_id}/avatar.webp`.
- `handle_new_user()` requires all profile fields in signup metadata. Auth paths that do not send this metadata (admin-created users in the dashboard, future OAuth) will fail with a trigger error. Update the trigger before adding such a path. In `0003_hardening.sql`, the trigger also enforces the 2-digit roll, class 3–10, and 11-digit BD phone format at signup, so a direct API call cannot bypass the form.
- `0003_hardening.sql` removes anonymous execute access from the deletion RPCs and trigger functions, blocks direct profile `id` and `email` changes from client sessions, and adds an advisory lock so two concurrent demotions/deletions cannot remove the last active admin together.

### 3. Seed the first admin

Sign up once through `join.html` (or **Authentication → Users → Add user** with the profile metadata), then run this in the SQL editor:

```sql
update public.profiles
set role = 'admin'
where email = 'you@example.com';
```

The guard trigger allows this because SQL editor calls have no `auth.uid()`. Do not auto-promote users from the frontend.

### 4. Configure Auth URLs and redirects

In **Authentication → URL Configuration**:

- **Site URL**: `https://iaitorg.info`
- **Redirect URLs**: add all of these:
  - `https://iaitorg.info/**`
  - `http://localhost:5173/**`

The site uses relative links and builds reset/confirmation redirects from the current origin, so `www.iaitorg.info` and HTTP requests redirect to `https://iaitorg.info` and auth links stay on the production domain. Remove any old `*.vercel.app` redirect URLs.

### 5. Email confirmation and Turnstile

- **Email confirmation** is recommended on at launch. While developing without email delivery, turn it off in **Authentication → Providers → Email → Confirm email**. The signup page handles both cases: with confirmation off it goes straight to `account.html`; with confirmation on it shows a "check your inbox" state.
- **Password reset emails** need SMTP configured in **Authentication → SMTP Settings** (or Supabase's built-in email service under its rate limits). `forgot-password.html` shows a friendly error if the request fails.
- **Cloudflare Turnstile** is optional during local development. Leave `VITE_TURNSTILE_SITE_KEY` empty to hide the widget. When set, the widget renders on `join.html`, `login.html`, `forgot-password.html`, and the delete-account confirmation on `account.html`. Its token is sent to Supabase `signUp`, `signInWithPassword` (login and delete confirmation), and `resetPasswordForEmail`. Supabase CAPTCHA protection applies to all of these endpoints, so set the site key in every deployed build before you enable it. Add the matching **Turnstile secret key** in **Authentication → Attack Protection → CAPTCHA** (Supabase Auth settings), and add `localhost` and `iaitorg.info` in the Turnstile widget settings.
- **Disable public signups?** Keep email signups enabled, because account creation is membership.

### 6. Verify the access rules

With two test accounts and the anon key (or the browser console on the deployed site), check:

- Member A can select/update only their own `profiles` row; selecting Member B's row returns nothing.
- Member A cannot update `role` or `status` (trigger error).
- Member A cannot read Member B's avatar object; signed URLs work only for own avatar or admin.
- Non-admin visiting `admin.html` gets the "No access" state and cannot read the roster.
- `npm run build` succeeds.

## Deployment (SiteChai cPanel)

The site is static after `npm run build`; cPanel only needs the files in `dist/` inside `public_html`. No Node.js process or database runs on cPanel.

### 1. Prepare the domain on SiteChai

1. Point `iaitorg.info` to SiteChai: either use SiteChai's nameservers at your registrar, or set the A record to the SiteChai server IP from your welcome email.
2. In cPanel, confirm the document root for `iaitorg.info` is `public_html` (the main domain). Keep cPanel system folders such as `.well-known`, `cgi-bin`, and `mail` if they exist.
3. In **SSL/TLS Status**, run **AutoSSL** for `iaitorg.info` and `www.iaitorg.info` and wait until both show as active.

### 2. Build locally

1. Put the production values in `.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, optional `VITE_TURNSTILE_SITE_KEY`).
2. Run `npm install` and `npm run build`.
3. The output is in `dist/`. It includes `.htaccess`, `robots.txt`, and `sitemap.xml`, all pointing at `https://iaitorg.info`.

### 3. Upload to cPanel

1. Zip the **contents** of `dist/` (not the `dist` folder itself).
2. Open cPanel **File Manager** → `public_html` (or upload over SFTP/FTP). Back up or clear the old site files first, but keep `.well-known`.
3. Upload and extract the zip so `index.html` sits directly in `public_html`. Make sure the hidden `.htaccess` file is uploaded (enable **Settings → Show Hidden Files**).
4. Delete the zip after extraction.

### 4. Check after upload

- `https://iaitorg.info` loads the site; `http://` and `https://www.iaitorg.info` redirect to `https://iaitorg.info`.
- `https://iaitorg.info/404.html` and a missing URL show the purple 404 page.
- `https://iaitorg.info/sitemap.xml` and `https://iaitorg.info/robots.txt` show `https://iaitorg.info`.
- Signup, login, password reset, account, and admin work on the new domain (Supabase Auth URLs updated in section 4 above).
- In Google Search Console, add `https://iaitorg.info` as a property and submit `/sitemap.xml`.

The `.htaccess` file sets HTTPS, `www` to bare-domain redirects, the 404 page, compression, MIME types, and cache headers. `vercel.json` is kept only for reference; it is not used by cPanel.

## Backend (Supabase)

The accounts backend is Supabase cloud, not cPanel. Moving the frontend to SiteChai does not move the backend. Keep the existing Supabase project to keep all users, profiles, and avatars; only update the production `.env.local`, Auth Site URL/redirects, and Turnstile domains. To move to a new Supabase project, run `supabase/migrations/0001`–`0003`, copy data, and recreate auth users. See the Accounts setup section above.

## Structure

- `index.html`, `about.html`, `events.html`, `gallery.html`, `executives.html`, `former-executives.html`, `contact.html`, `join.html`: public pages
- `login.html`, `forgot-password.html`, `reset-password.html`: auth pages (noindex)
- `account.html`: member profile, avatar, password, sign out (protected, noindex)
- `admin.html`: admin panel (protected, admin only, noindex)
- `src/lib/`: Supabase client, constants, validation, avatar processing, auth/nav helpers
- `src/pages/`: page scripts for the auth, account, and admin pages
- `supabase/migrations/0001_accounts.sql`, `supabase/migrations/0002_self_delete.sql`, `supabase/migrations/0003_hardening.sql`: database, RLS, RPC, Storage, self-delete, and security hardening
- `iait.css`: IAIT-specific design system and layout (on top of `style.css`)
- `main.js`: loader, cursor, page transitions, filters, lightbox, forms, auth nav
- `data/`: events, gallery albums, and executive committees
- `data/gallery-dimensions.json`: intrinsic sizes for the gallery photos, so the masonry keeps its layout while images stream in. Regenerate with `python3 scripts/measure_gallery.py` after the photos change.
- `scripts/inject-content.mjs`: injects content into the HTML marker sections
- `scripts/generate-sitemap.mjs`: writes `dist/sitemap.xml` (public pages only)
- `scripts/prepare_assets.py`: rebuilds optimized images and data from source assets
- `scripts/measure_gallery.py`: records gallery photo sizes for stable layout
- `scripts/make_thumbs.py`: generates thumbnails for the homepage mosaics
- `public/`: images, fonts, favicons, generated thumbnails, `robots.txt`, and `.htaccess` (copied into `dist/`)
- `vercel.json`: old Vercel config, kept for reference only

## Notes

- Gallery has 202 photos across 8 albums.
- Executives data covers all 8 IAIT committees: the current 8th EC (24 members, all with photos) and the seven former committees in the archive (198 members, 1st through 7th).
- Profile and avatar data are private: there is no public member directory. Avatars are 512×512 WebP (under 100 KB) uploaded to the private `avatars` bucket and displayed through short-lived signed URLs, with initials as fallback.
- Branches are exactly `Motijheel`, `Banasree`, and `Mugda`. Class levels are `3` to `10`. Interests use the 8 discipline titles from `data/disciplines.json`.
