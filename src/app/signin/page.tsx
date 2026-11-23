"use client";

import React, { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { AuthForm } from "@/components/auth/AuthForm";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { BottomNavigation } from "@/components/layout/BottomNavigation";

/** Only allow same-site relative redirects */
function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/settings";
}

function SignInContent() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const reason = params.get("reason") === "chat" ? "Please sign in or create an account to chat with UG Made support." : undefined;
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && user) router.replace(user.role === "rider" ? "/rider" : next);
  }, [loading, user, next, router]);

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <Header />
      <main className="flex-1 w-full max-w-md mx-auto px-4 py-8 pb-24">
        <h1 className="text-xl font-black text-gray-900 mb-4">Sign in to UG Made</h1>
        <AuthForm reason={reason} redirectTo={next} onSuccess={() => router.replace(next)} />
      </main>
      <Footer />
      <BottomNavigation />
    </div>
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={null}>
      <SignInContent />
    </Suspense>
  );
}
