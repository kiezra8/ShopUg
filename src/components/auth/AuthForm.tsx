"use client";

import React, { useState } from "react";
import { LogIn, UserPlus, Loader2, MailCheck, Eye, EyeOff } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

interface AuthFormProps {
  /** Called after a successful sign-in */
  onSuccess?: () => void;
  /** Short line explaining why sign-in is needed */
  reason?: string;
}

export const AuthForm: React.FC<AuthFormProps> = ({ onSuccess, reason }) => {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmSent, setConfirmSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === "signup" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    const res =
      mode === "signin"
        ? await signIn(email, password)
        : await signUp({ email, password, full_name: fullName, phone });
    setBusy(false);
    if (res.error) return setError(res.error);
    if (res.needsConfirmation) return setConfirmSent(true);
    onSuccess?.();
  };

  if (confirmSent) {
    return (
      <div className="text-center p-6 bg-emerald-50 border border-emerald-200 rounded-2xl">
        <MailCheck size={36} className="mx-auto text-emerald-700 mb-2" />
        <h2 className="text-base font-black text-gray-900">Check your email</h2>
        <p className="text-xs text-gray-600 mt-1">
          We sent a confirmation link to <strong>{email}</strong>. Tap it, then come back and sign in.
        </p>
        <button
          onClick={() => {
            setConfirmSent(false);
            setMode("signin");
          }}
          className="mt-4 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-lg"
        >
          Back to sign in
        </button>
      </div>
    );
  }

  const input = "w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-emerald-700";

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6 shadow-2xs">
      <div className="flex bg-gray-100 rounded-xl p-1 mb-5">
        {(["signin", "signup"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              setError(null);
            }}
            className={`flex-1 py-2 text-xs font-black rounded-lg transition flex items-center justify-center gap-1.5 ${
              mode === m ? "bg-white text-emerald-800 shadow-xs" : "text-gray-500"
            }`}
          >
            {m === "signin" ? <LogIn size={14} /> : <UserPlus size={14} />}
            {m === "signin" ? "Sign In" : "Sign Up"}
          </button>
        ))}
      </div>

      {reason && <p className="text-xs text-gray-600 mb-4">{reason}</p>}

      <form onSubmit={handleSubmit} className="space-y-3">
        {mode === "signup" && (
          <>
            <label className="block text-xs">
              <span className="block font-medium text-gray-700 mb-1">Full name *</span>
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className={input} autoComplete="name" />
            </label>
            <label className="block text-xs">
              <span className="block font-medium text-gray-700 mb-1">Phone number</span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+256 7XX XXX XXX"
                className={input}
                autoComplete="tel"
              />
            </label>
          </>
        )}
        <label className="block text-xs">
          <span className="block font-medium text-gray-700 mb-1">Email *</span>
          <input
            type={mode === "signin" ? "text" : "email"}
            inputMode="email"
            autoCapitalize="none"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={input}
            autoComplete={mode === "signin" ? "username" : "email"}
            placeholder={mode === "signin" ? "Email (riders: your rider login)" : undefined}
          />
        </label>
        <label className="block text-xs">
          <span className="block font-medium text-gray-700 mb-1">Password *</span>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${input} pr-10`}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              className="absolute right-2.5 top-2.5 text-gray-400 hover:text-gray-700"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </label>

        {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

        <button
          type="submit"
          disabled={busy}
          className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-black text-sm rounded-xl flex items-center justify-center gap-2"
        >
          {busy && <Loader2 size={16} className="animate-spin" />}
          {mode === "signin" ? "Sign In" : "Create Account"}
        </button>
      </form>
    </div>
  );
};
