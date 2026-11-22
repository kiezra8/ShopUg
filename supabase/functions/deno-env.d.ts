// Editor-only type declarations for the Deno globals used by Supabase Edge Functions.
// Supabase runs these functions on Deno, which provides `Deno` itself — this file is never
// deployed or imported; it only stops VS Code's regular TypeScript checker from flagging `Deno`.
// (With the official Deno VS Code extension enabled for this folder, it isn't needed.)

declare namespace Deno {
  interface Env {
    get(key: string): string | undefined;
  }
  const env: Env;
  function serve(handler: (request: Request) => Response | Promise<Response>): unknown;
}
