// Supabase project settings.
// These two values are PUBLIC by design: the anon key ships in every Supabase website's
// browser code and only allows what the database's Row Level Security rules permit
// (shoppers read; only the admin changes products, pictures and slides).
// Keeping them here means no environment variables are needed on Cloudflare.
// Secrets (the Gemini API key, the service-role key) are NEVER put here — Gemini's key
// lives in Supabase Edge Function secrets.
// Environment variables, if set, still take priority (e.g. for a separate test project).

export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fvyeuvrcpeslwauxwlxp.supabase.co";

export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ2eWV1dnJjcGVzbHdhdXh3bHhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUzMzc0MTAsImV4cCI6MjExMDkxMzQxMH0.ygefqb275qiWjNnLgvUvG1tZybxJalSC9OwnLnRvO4g";
