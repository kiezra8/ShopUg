"use client";

// UG Made — one sign-in screen: Continue with Google, then sign in, and right below it
// "Don't have an account? Create an account" which opens the sign-up form underneath.

import React, { useState } from "react";
import { Loader2, MailCheck, Eye, EyeOff, UserPlus, ChevronDown } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

interface AuthFormProps {
  /** Called after a successful sign-in */
  onSuccess?: () => void;
  /** Short line explaining why sign-in is needed */
  reason?: string;
  /** Page to come back to after signing in with Google */
  redirectTo?: string;
}

/** Google "G" mark (brand colours) */
function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function PasswordInput({
  value,
  onChange,
  autoComplete,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  className: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? "text" : "password"}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${className} pr-10`}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-2.5 top-2.5 text-gray-400 hover:text-gray-700"
        aria-label={show ? "Hide password" : "Show password"}
      >
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}

export const AuthForm: React.FC<AuthFormProps> = ({ onSuccess, reason, redirectTo }) => {
  const { signIn, signUp, signInWithGoogle } = useAuth();

  // Sign in
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sign up (opens below sign in)
  const [showSignUp, setShowSignUp] = useState(false);
  const [suName, setSuName] = useState("");
  const [suPhone, setSuPhone] = useState("");
  const [suEmail, setSuEmail] = useState("");
  const [suPassword, setSuPassword] = useState("");
  const [suBusy, setSuBusy] = useState(false);
  const [suError, setSuError] = useState<string | null>(null);
  const [confirmSentTo, setConfirmSentTo] = useState<string | null>(null);

  // Google
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await signIn(email, password);
    setBusy(false);
    if (res.error) return setError(res.error);
    onSuccess?.();
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuError(null);
    if (suPassword.length < 8) return setSuError("Password must be at least 8 characters.");
    setSuBusy(true);
    const res = await signUp({ email: suEmail, password: suPassword, full_name: suName, phone: suPhone });
    setSuBusy(false);
    if (res.error) return setSuError(res.error);
    if (res.needsConfirmation) return setConfirmSentTo(suEmail);
    onSuccess?.();
  };

  const handleGoogle = async () => {
    setGoogleError(null);
    setGoogleBusy(true);
    const res = await signInWithGoogle(redirectTo);
    // On success the browser leaves for Google, so we only get here on a problem
    if (res.error) {
      setGoogleError(res.error);
      setGoogleBusy(false);
    }
  };

  if (confirmSentTo) {
    return (
      <div className="text-center p-6 bg-emerald-50 border border-emerald-200 rounded-2xl">
        <MailCheck size={36} className="mx-auto text-emerald-700 mb-2" />
        <h2 className="text-base font-black text-gray-900">Check your email</h2>
        <p className="text-xs text-gray-600 mt-1">
          We sent a confirmation link to <strong>{confirmSentTo}</strong>. Tap it, then come back and sign in.
        </p>
        <button
          onClick={() => {
            setConfirmSentTo(null);
            setShowSignUp(false);
            setEmail(confirmSentTo);
          }}
          className="mt-4 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-lg"
        >
          Back to sign in
        </button>
      </div>
    );
  }

  const input = "w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-emerald-700";
  const label = "block font-medium text-gray-700 mb-1";

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6 shadow-2xs">
      {reason && <p className="text-xs text-gray-600 mb-4">{reason}</p>}

      {/* Continue with Google */}
      <button
        type="button"
        onClick={handleGoogle}
        disabled={googleBusy}
        className="w-full py-2.5 border border-gray-300 hover:bg-gray-50 disabled:opacity-60 rounded-xl text-sm font-bold text-gray-800 flex items-center justify-center gap-2.5"
      >
        {googleBusy ? <Loader2 size={18} className="animate-spin" /> : <GoogleIcon />}
        Continue with Google
      </button>
      {googleError && <p className="mt-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{googleError}</p>}

      <div className="flex items-center gap-3 my-4" aria-hidden="true">
        <span className="flex-1 h-px bg-gray-200" />
        <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">or</span>
        <span className="flex-1 h-px bg-gray-200" />
      </div>

      {/* Sign in */}
      <form onSubmit={handleSignIn} className="space-y-3">
        <label className="block text-xs">
          <span className={label}>Email</span>
          <input
            type="text"
            inputMode="email"
            autoCapitalize="none"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={input}
            autoComplete="username"
            placeholder="Email (riders: your rider login)"
          />
        </label>
        <label className="block text-xs">
          <span className={label}>Password</span>
          <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" className={input} />
        </label>
        {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-black text-sm rounded-xl flex items-center justify-center gap-2"
        >
          {busy && <Loader2 size={16} className="animate-spin" />}
          Sign In
        </button>
      </form>

      {/* No account? Sign up — right below */}
      <div className="mt-5 pt-4 border-t border-gray-100">
        <button
          type="button"
          onClick={() => setShowSignUp((s) => !s)}
          className="w-full flex items-center justify-center gap-1.5 text-sm text-gray-600"
          aria-expanded={showSignUp}
        >
          Don&apos;t have an account?
          <span className="font-black text-emerald-700 inline-flex items-center gap-1">
            Create an account <ChevronDown size={15} className={`transition ${showSignUp ? "rotate-180" : ""}`} />
          </span>
        </button>

        {showSignUp && (
          <form onSubmit={handleSignUp} className="space-y-3 mt-4">
            <label className="block text-xs">
              <span className={label}>Full name</span>
              <input required value={suName} onChange={(e) => setSuName(e.target.value)} className={input} autoComplete="name" />
            </label>
            <label className="block text-xs">
              <span className={label}>Phone number</span>
              <input type="tel" value={suPhone} onChange={(e) => setSuPhone(e.target.value)} placeholder="+256 7XX XXX XXX" className={input} autoComplete="tel" />
            </label>
            <label className="block text-xs">
              <span className={label}>Email</span>
              <input type="email" required value={suEmail} onChange={(e) => setSuEmail(e.target.value)} className={input} autoComplete="email" />
            </label>
            <label className="block text-xs">
              <span className={label}>Create a password (8+ characters)</span>
              <PasswordInput value={suPassword} onChange={setSuPassword} autoComplete="new-password" className={input} />
            </label>
            {suError && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{suError}</p>}
            <button
              type="submit"
              disabled={suBusy}
              className="w-full py-3 border-2 border-emerald-700 text-emerald-800 hover:bg-emerald-50 disabled:opacity-60 font-black text-sm rounded-xl flex items-center justify-center gap-2"
            >
              {suBusy ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
              Create Account
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
