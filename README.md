# Paper

A simple tasks and goals app. It is a Vite + React PWA. Login and sync use Supabase.

## Set up Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Open the SQL editor and run the contents of `supabase/schema.sql`.
3. In **Project Settings → API**, copy the project URL and the `anon` public key.
4. Under **Authentication → Providers → Email**, turn off **Confirm email** if you want sign-up to sign in right away. If it stays on, confirm the email link first.

## Run locally

```bash
cp .env.example .env.local
# Put your Supabase URL and anon key in .env.local.
npm install
npm run dev
```

## Deploy with Vercel

1. Push this folder to a new GitHub repository.
2. Import the repository at [vercel.com](https://vercel.com). `vercel.json` sets the build command and `dist/client` output folder.
3. Add these environment variables in Vercel for Production, Preview, and Development:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy.

Old accounts and data from the previous backend do not move by themselves. Create an account in the app and add your data again, or move the old data by hand.
