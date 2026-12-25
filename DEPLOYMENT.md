# IAIT — hosting, backend and email setup guide

This guide moves the IAIT site to **Vercel** (auto deploy from GitHub), keeps the accounts
system on **Supabase**, and sets up department email with **ImprovMX** (inbound) and
**Brevo** (outbound).

Target result:

| Part | Service | What it does |
| --- | --- | --- |
| Website | Vercel (free) | Builds this repo on every push to `main`, serves `https://iaitorg.info` |
| Accounts | Supabase (free) | Login, profiles, avatars — already built into the site |
| Inbound email | ImprovMX (free) | `dmg@iaitorg.info` forwards to a Gmail inbox |
| Outbound email | Brevo (free) | Gmail sends "as" `dmg@iaitorg.info` through Brevo SMTP |
| DNS | SiteChai | Keeps the domain records, including MX and SPF |

Domain stays `iaitorg.info` (no `www`). The `www` address redirects to it.

Do the parts in this order: Supabase, then Vercel, then email. The DNS cut is short and
you can roll it back.

---

## Part 0 — What you need before you start

- Access to the GitHub repo `SaqinNoor/iait-homepage`.
- Vercel account (sign in with GitHub).
- Supabase account.
- ImprovMX account and Brevo account (both free, no card).
- SiteChai client area login, for DNS (Zone Editor or the DNS section).
- The 7 department Gmail addresses that receive the forwarded mail.
- A local copy of the repo with `.env.local` filled in (for testing).

Values used below:

- Supabase URL: `https://<project-ref>.supabase.co`
- Supabase anon key: from Supabase → Project Settings → API
- Vercel A record and `www` CNAME: **copy from the Vercel dashboard**, do not copy from an old project

---

## Part 1 — Supabase backend

### 1.1 Create the project

1. Go to [supabase.com](https://supabase.com), create a project. Pick a region near Bangladesh
   (Singapore or Mumbai).
2. Save the database password somewhere safe.
3. Open **Project Settings → API**. Copy the **Project URL** and the **anon (publishable) key**.
4. Do **not** put the `service_role` key anywhere in this site. It is a secret.

### 1.2 Put the keys in the local env file

```bash
cd site   # the repo root is the `site/` folder on disk
cp .env.example .env.local
```

Edit `.env.local`:

```bash
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
VITE_TURNSTILE_SITE_KEY=
```

`.env.local` is gitignored. Add the same two values to Vercel later (Part 2.3), because the
build on Vercel does not read your local file.

### 1.3 Run the database migrations

Open **SQL Editor** in Supabase. Run these files in order, one at a time, each full content:

```text
supabase/migrations/0001_accounts.sql
supabase/migrations/0002_self_delete.sql
supabase/migrations/0003_hardening.sql
```

They are safe to re-run. They create the `profiles` table, the signup trigger, RLS policies,
the admin and self-delete functions, and the private `avatars` storage bucket.

The full list of what each file creates is in `README.md` → "Accounts setup".

### 1.4 Make the first admin

1. Build and run the site locally (`npm run dev` in the repo), sign up once at `/join.html`.
   Or use **Authentication → Users → Add user** with the full profile metadata.
2. In the SQL Editor:

```sql
update public.profiles
set role = 'admin'
where email = 'you@example.com';
```

### 1.5 Auth URLs

**Authentication → URL Configuration**:

- **Site URL**: `https://iaitorg.info`
- **Redirect URLs**:
  - `https://iaitorg.info/**`
  - `http://localhost:5173/**`

Remove every old `*.vercel.app` entry. Auth mail links must point at the real domain.

### 1.6 Auth email (password reset and confirmation)

Supabase's built-in mail has a low rate limit. For real use, add SMTP at
**Authentication → SMTP Settings**. Use your Brevo SMTP details from Part 3:

| Field | Value |
| --- | --- |
| Host | `smtp-relay.brevo.com` |
| Port | `587` |
| Username | the `...@smtp-brevo.com` login from Brevo |
| Password | the Brevo SMTP key |
| Sender email | `no-reply@iaitorg.info` |
| Sender name | `IAIT` |

Create the sender in Brevo first (Part 3.3), and add `no-reply@iaitorg.info` as an ImprovMX
alias that forwards to your inbox, so bounces are visible.

### 1.7 Turnstile (optional)

1. Cloudflare dashboard → Turnstile → add a widget for `iaitorg.info` and `localhost`.
2. Put the **site key** in `VITE_TURNSTILE_SITE_KEY` (local and Vercel).
3. Put the **secret key** in Supabase → **Authentication → Attack Protection → CAPTCHA**.
4. Rebuild. The widget then shows on `join.html`, `login.html`, `forgot-password.html` and
   the delete-account box on `account.html`.

### 1.8 Check Supabase

- Sign up, log in, change the password, delete a test account.
- Open `account.html` and `admin.html` with a normal user: `admin.html` must say "No access".
- Upload an avatar. It shows through a signed link.

---

## Part 2 — Vercel website hosting

### 2.1 Import the repo

1. Vercel → **Add New → Project** → import `SaqinNoor/iait-homepage`.
2. **Root Directory**: leave it empty. The repo root is the site.
3. Framework preset: **Vite**. Build command `npm run build`. Output directory `dist`.
   Vercel reads `vercel.json`, so these are already correct.

### 2.2 Branch

Production branch: `main`. Each push to `main` deploys. Other branches get preview URLs,
which is handy for checking a change before it goes live.

### 2.3 Environment variables

**Settings → Environment Variables**. Add for Production, Preview and Development:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
VITE_TURNSTILE_SITE_KEY   (only if you use Turnstile)
```

These are baked in at build time. If you change one, redeploy.

### 2.4 First deploy

Click **Deploy**. Check the preview URL (`*.vercel.app`) before you touch DNS. Sign up,
log in, open a gallery album, check the mobile layout.

### 2.5 Add the domain

**Settings → Domains → Add**:

1. `iaitorg.info`
2. `www.iaitorg.info`

Set `iaitorg.info` as the **primary**. Vercel then redirects `www` to the bare domain.
The dashboard shows the exact DNS records to create. Write them down.

### 2.6 DNS records at SiteChai

cPanel → **Zone Editor** (`iaitorg.info`) → Manage. Change only these:

| Type | Name | Value | Note |
| --- | --- | --- | --- |
| A | `iaitorg.info` | the IP Vercel shows (often `76.76.21.21`) | replace the old `94.130.22.227` |
| CNAME | `www` | the `...vercel-dns-...com` target Vercel shows | replace the old CNAME to `iaitorg.info` |

Leave these alone: MX, SPF TXT, DKIM, DMARC, and the `mail` record. Changing only the web
records keeps email working.

If Vercel asks for a `_vercel` TXT record for domain verification, add it.

Wait 5–30 minutes. Vercel issues the HTTPS certificate by itself.

### 2.7 What changes from cPanel hosting

- `.htaccess` is **not used** on Vercel. Compression, MIME types and the HTTPS redirect are
  handled by Vercel.
- The 404 page still works: `dist/404.html` is served for missing paths.
- `www` → bare domain redirect comes from the Vercel domain setting, not `.htaccess`.
- Cache headers come from `vercel.json`.
- cPanel hosting is then only needed for DNS. You can keep the plan, or move DNS to
  Cloudflare (free) and cancel the plan later.

### 2.8 Check the site

```bash
curl -I https://iaitorg.info          # 200, HTTPS
curl -I https://www.iaitorg.info      # 301 to https://iaitorg.info
curl -s https://iaitorg.info/sitemap.xml | head
curl -s https://iaitorg.info/robots.txt
curl -I https://iaitorg.info/no-such-page   # 404 page
```

Then check in a browser: signup, login, password reset mail arrives, account page, admin page.
In Google Search Console, add `https://iaitorg.info` and submit `/sitemap.xml`.

### 2.9 Rollback

If something breaks, set the `@` A record back to `94.130.22.227` at SiteChai. The old
cPanel site returns in a few minutes, as long as you did not delete its files.

---

## Part 3 — Email: ImprovMX in, Brevo out

There is **no mailbox on the hosting**. Every address is a forward to a Gmail inbox.
Reading happens in Gmail. Sending happens in Gmail through Brevo.

Free-plan limits: ImprovMX 1 domain, 25 aliases, 500 forwards a day. Brevo 300 sends a day.

### 3.1 ImprovMX (inbound)

1. Sign up at [improvmx.com](https://improvmx.com), add domain `iaitorg.info`.
2. ImprovMX shows the DNS records. At SiteChai, replace the old MX:

| Type | Name | Value | Priority |
| --- | --- | --- | --- |
| MX | `iaitorg.info` | `mx1.improvmx.com` | 10 |
| MX | `iaitorg.info` | `mx2.improvmx.com` | 20 |

   Delete the old MX record (`0 iaitorg.info`). Keep the `mail` CNAME if you keep cPanel.

3. Add the SPF record (Part 3.4).
4. Create the aliases. These are the same addresses the website shows on `contact.html`:

| Alias | Department | Forwards to |
| --- | --- | --- |
| `contact@iaitorg.info` | General inbox | main Gmail |
| `admin@iaitorg.info` | Administration | administration Gmail |
| `pnr@iaitorg.info` | Programming & Robotics | `8thpnriait@gmail.com` |
| `dmg@iaitorg.info` | Digital Media & Graphics | `8thdmgiait@gmail.com` |
| `hr@iaitorg.info` | Human Resource | `8thhriait@gmail.com` |
| `rnr@iaitorg.info` | Research & Relation | `8thrnriait@gmail.com` |
| `mno@iaitorg.info` | Marketing and Organizing | `8thmnoiait@gmail.com` |
| `no-reply@iaitorg.info` | Auth mail | main Gmail |

   Replace the guessed Gmail names with the real inboxes of each department. A catch-all
   `*@iaitorg.info` → main Gmail is free on all plans and catches typos and old addresses.

5. Wait for the DNS check to pass in ImprovMX. Send a test from an outside Gmail to one alias.

### 3.2 Brevo (outbound)

1. Sign up at [brevo.com](https://www.brevo.com).
2. **Senders, Domains & IPs → Domains → Add domain** `iaitorg.info`.
3. Choose **individual DNS records**. Brevo gives you:
   - a **Brevo code** (TXT),
   - a **DKIM** record (1 TXT or 2 CNAME),
   - a **DMARC** record.

   Add these to the SiteChai DNS zone. Keep one DMARC record only — if SiteChai already has
   `v=DMARC1; p=none;`, keep that and skip the new one.
4. Click verify in Brevo. DNS can take up to 48 hours, usually minutes.

### 3.3 Add the senders

**Senders** → add each address you send from: `contact@`, `admin@`, `pnr@`, `dmg@`, `hr@`,
`rnr@`, `mno@`. Because the domain is authenticated, you do not need the 6-digit code for
any of them.

### 3.4 SPF record

One TXT record at `@` (root). If a record exists, edit it. Do not add a second SPF record.

```text
v=spf1 include:spf.improvmx.com include:spf.brevo.com ~all
```

Remove `include:spf-c.mailbaby.net` only if you no longer send mail from cPanel.
SPF allows at most 10 lookups; this uses 2.

### 3.5 Brevo SMTP key

**SMTP & API → SMTP** tab → generate an SMTP key. You get:

| Field | Value |
| --- | --- |
| Host | `smtp-relay.brevo.com` |
| Port | `587` (TLS) or `465` (SSL) |
| Login | the `...@smtp-brevo.com` address shown |
| Password | the SMTP key |

The login is not a sender address. Never put it in the From field.

### 3.6 Gmail "Send mail as"

Do this in each department Gmail:

1. Gmail → Settings → **Accounts and Import** → "Send mail as" → **Add another email address**.
2. Name: the department name. Email: `dmg@iaitorg.info` (the real address).
3. Uncheck "Treat as an alias" if you want it to behave as a separate account.
4. SMTP server `smtp-relay.brevo.com`, port `587`, TLS.
   Username: the Brevo SMTP login. Password: the SMTP key.
5. Save. Gmail sends a code to `dmg@iaitorg.info`. It arrives through ImprovMX in the same
   Gmail. Open it and click the link, or paste the code.
6. In "Send mail as", set **Reply from the same address the message was sent to**.
   Set the department address as the default if you want.

Repeat for each department Gmail and each address.

### 3.7 Check email end to end

1. From an outside Gmail, send to `dmg@iaitorg.info`. It should appear in the department Gmail
   within a few seconds. Reply to it. The reply must come from `dmg@iaitorg.info`.
2. In the received Gmail, open the reply → **Show original**. Look for:
   - `SPF: PASS` with `spf.brevo.com` or `spf.improvmx.com`,
   - `DKIM: PASS` with `d=iaitorg.info`,
   - `DMARC: PASS`.
3. If DMARC fails, check the Brevo DKIM record first.

### 3.8 After a few weeks

Change DMARC from `p=none` to `p=quarantine`, then to `p=reject`, once the reports show no
failures. Keep the ImprovMX SPF include while you use it.

---

## Full DNS table (target state)

| Type | Name | Value | Purpose |
| --- | --- | --- | --- |
| A | `@` | Vercel IP | Website |
| CNAME | `www` | Vercel `...vercel-dns-...com` | Website, redirects to apex |
| TXT | `_vercel` | value from Vercel (only if asked) | Domain check |
| MX | `@` | `mx1.improvmx.com` (10), `mx2.improvmx.com` (20) | Inbound mail |
| TXT | `@` | `v=spf1 include:spf.improvmx.com include:spf.brevo.com ~all` | SPF |
| TXT | `@` | Brevo code | Brevo domain check |
| TXT/CNAME | as Brevo shows | Brevo DKIM | DKIM signing |
| TXT | `_dmarc` | `v=DMARC1; p=none;` then tighten | DMARC |

---

## Costs

| Service | Plan | Limit that matters |
| --- | --- | --- |
| Vercel | Hobby, free | Personal or non-commercial use only; 100 GB bandwidth a month |
| Supabase | Free | 500 MB database, 1 GB storage; project pauses after a week of no use |
| ImprovMX | Free | 1 domain, 25 aliases, 500 forwards a day, no sending |
| Brevo | Free | 300 sends a day |
| SiteChai | Paid | Now only DNS (and the old files) |

**Vercel Hobby is for non-commercial use.** A club site with no ads and no payments is
normally fine. If Vercel ever flags the account, you need Pro (about $20 a month).
Supabase's free project pauses after about one week of no traffic. The site keeps it
active with `api/keepalive.js` (`https://iaitorg.info/api/keepalive`), which runs a real
PostgREST query against the RLS-protected `profiles` table with the anon key. `vercel.json`
schedules it four times a day with Vercel Cron (no repository commits needed), and a free
UptimeRobot keyword monitor checks the endpoint every 30 minutes and emails you if it fails
(`503` when Supabase reports paused-project code `540`). If it still gets paused, open the
dashboard and restore it, or upgrade to Pro for a club that must stay up.

---

## Gotchas

- **Do not create mailboxes in cPanel.** The MX points at ImprovMX, so cPanel mailboxes would
  not receive anything. Your 5-mailbox limit is then irrelevant.
- **`.env.local` never reaches Vercel.** Set the `VITE_` values in the Vercel project.
- **Changing a `VITE_` value needs a redeploy.** Vite writes the values into the built files.
- **Keep the DNS at SiteChai.** If you move nameservers to Vercel DNS, you must recreate every
  MX, SPF, DKIM and DMARC record by hand, or email stops.
- **Only one SPF record.** Merge includes into one TXT record.
- **Brevo login is not a sender.** The From address must be a verified sender on
  `iaitorg.info`.
- **The old `vercel.json` is small.** It has cache headers only. If a `www` redirect or the
  404 page misbehaves, check the Vercel domain settings first, then `vercel.json`.
- **cPanel `.htaccess` is ignored by Vercel.** Do not debug it there.
