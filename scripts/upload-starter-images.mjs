// One-time: upload the starter photos (supabase/starter-images) to the Supabase
// "site-images" bucket at starter/<file>. The seed SQL already points at these URLs.
//
// Usage (after running supabase/setup_all.sql):
//   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=... node scripts/upload-starter-images.mjs
//
// Reads NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY from .env.local.

import { createClient } from "@supabase/supabase-js";
import { readFileSync, readdirSync } from "node:fs";
import { join, extname } from "node:path";

function loadEnv(file) {
  try {
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  } catch {
    // no .env.local
  }
}
loadEnv(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
if (!url || !anon || !email || !password) {
  console.error("Need NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY (in .env.local), ADMIN_EMAIL and ADMIN_PASSWORD.");
  process.exit(1);
}

const supabase = createClient(url, anon, { auth: { persistSession: false } });
const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
if (signInError) {
  console.error("Admin sign-in failed:", signInError.message);
  process.exit(1);
}

const dir = "supabase/starter-images";
const types = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
let failed = 0;
for (const file of readdirSync(dir)) {
  const type = types[extname(file).toLowerCase()];
  if (!type) continue;
  const { error } = await supabase.storage
    .from("site-images")
    .upload(`starter/${file}`, readFileSync(join(dir, file)), { contentType: type, upsert: true });
  if (error) {
    failed++;
    console.error(`✗ ${file}: ${error.message}`);
  } else {
    console.log(`✓ starter/${file}`);
  }
}
await supabase.auth.signOut();
process.exit(failed ? 1 : 0);
