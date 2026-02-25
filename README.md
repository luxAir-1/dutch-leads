# Dutch Leads

B2B Lead Database for Dutch Tech Companies.

## Features

- **500+ Companies** - Verified Dutch tech companies
- **850+ Emails** - Direct decision maker contacts
- **Tech Stack** - Technologies used by each company
- **Google Auth** - Secure login via Supabase
- **Stripe Payments** - Instant checkout

## Tech Stack

- **Frontend**: HTML, Tailwind CSS, Supabase Auth
- **Backend**: Node.js, Express-style server
- **Auth**: Supabase (Google OAuth)
- **Payments**: Stripe
- **Deploy**: Vercel (frontend) + Railway (backend)

## Quick Start

```bash
# Install dependencies
npm install

# Copy environment template
cp .env.example .env

# Add your keys to .env
# - SUPABASE_URL
# - SUPABASE_ANON_KEY
# - STRIPE_SECRET_KEY

# Run locally
npm start
```

## Setup

### 1. Supabase

1. Go to [supabase.com](https://supabase.com) and create a project
2. Enable Google OAuth in Authentication → Providers
3. Create tables:

```sql
-- Purchases table
CREATE TABLE purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  plan TEXT NOT NULL,
  amount INTEGER,
  stripe_session_id TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Downloads table
CREATE TABLE downloads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  plan TEXT NOT NULL,
  downloaded_at TIMESTAMP DEFAULT NOW()
);
```

4. Copy keys to `.env`:
   - `SUPABASE_URL` - from Project Settings → API
   - `SUPABASE_ANON_KEY` - from Project Settings → API
   - `SUPABASE_SERVICE_KEY` - from Project Settings → API

### 2. Stripe

1. Go to [dashboard.stripe.com](https://dashboard.stripe.com)
2. Create 3 products:
   - **Starter** - €99
   - **Professional** - €199
   - **Enterprise** - €499
3. Copy price IDs to `.env`
4. Copy API keys to `.env`

### 3. Deploy

**Frontend (Vercel):**
```bash
vercel
```

**Backend (Railway):**
```bash
railway login
railway init
railway up
```

## Environment Variables

| Variable | Description |
|----------|-------------|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Supabase anonymous key |
| `SUPABASE_SERVICE_KEY` | Supabase service role key |
| `STRIPE_PUBLISHABLE_KEY` | Stripe publishable key |
| `STRIPE_SECRET_KEY` | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `PRICE_STARTER` | Stripe price ID for €99 plan |
| `PRICE_PROFESSIONAL` | Stripe price ID for €199 plan |
| `PRICE_ENTERPRISE` | Stripe price ID for €499 plan |

## Project Structure

```
dutch-leads/
├── api/
│   └── server.js        # Backend API
├── public/
│   ├── index.html       # Landing page
│   └── success.html     # Post-purchase page
├── data/
│   ├── leads-starter.csv
│   ├── leads-professional.csv
│   └── leads-enterprise.csv
├── scripts/
│   ├── scraper.js       # Lead generator
│   └── enrich-emails.js # Email enrichment
├── package.json
├── vercel.json          # Vercel config
├── railway.json         # Railway config
└── .env.example         # Environment template
```

## License

MIT