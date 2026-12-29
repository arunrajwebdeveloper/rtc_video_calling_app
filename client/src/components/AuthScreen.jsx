import React, { useState } from "react";
import {
  ShieldCheck,
  User,
  Lock,
  ArrowRight,
  Video,
  Smartphone,
  Mail,
  Sparkles,
} from "lucide-react";
import { toast } from "react-toastify";
import { soundManager } from "../lib/sound.js";

const inputClass =
  "w-full bg-slate-800/80 border border-slate-700/80 rounded-xl py-3 pl-11 pr-4 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all text-sm font-medium";

export default function AuthScreen({ onAuthSuccess, serverURL }) {
  const [isLogin, setIsLogin] = useState(true);
  const [identifier, setIdentifier] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    soundManager.init();
    setError("");

    if (!password.trim()) {
      setError("Please enter your password.");
      return;
    }

    if (isLogin && !identifier.trim()) {
      setError("Please enter your username, email, or mobile number.");
      return;
    }

    if (!isLogin) {
      const cleanName = name.trim().replace(/\s+/g, " ");
      if (cleanName.length < 2 || cleanName.length > 60) {
        setError("Enter your full name (2-60 characters).");
        return;
      }
      if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError("Enter a valid email address.");
        return;
      }
      if (mobileNumber.trim()) {
        const digits = mobileNumber.replace(/\D/g, "");
        if (digits.length < 7 || digits.length > 15) {
          setError("Enter a valid mobile number (7-15 digits).");
          return;
        }
      }
    }

    setLoading(true);
    const endpoint = isLogin ? "/api/auth/login" : "/api/auth/register";

    try {
      const res = await fetch(`${serverURL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isLogin
            ? {
                identifier: identifier.trim(),
                password: password.trim(),
              }
            : {
                name: name.trim(),
                password: password.trim(),
                ...(email.trim() ? { email: email.trim() } : {}),
                ...(mobileNumber.trim()
                  ? { mobileNumber: mobileNumber.trim() }
                  : {}),
              }
        ),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Authentication failed.");
      }

      if (!isLogin) {
        toast.success(
          `Account created! Your username is @${data.user.username}. You can change it later in Settings.`,
          { autoClose: 7000 }
        );
      }

      onAuthSuccess(data.user, data.accessToken, data.refreshToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-dvw h-dvh flex bg-slate-950 text-slate-100 select-none items-center justify-center p-4">
      <div className="w-full max-w-md max-h-[95dvh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl backdrop-blur-md">
        <div className="flex flex-col items-center mb-8 text-center">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center shadow-lg shadow-blue-500/25 mb-4">
            <Video className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            SecureRTC Chat & Call
          </h1>
          <p className="text-sm text-slate-400 mt-1 flex items-center gap-1">
            <ShieldCheck className="w-4 h-4 text-emerald-400 inline" />
            End-to-End Encrypted Communication
          </p>
        </div>

        {error && (
          <div className="mb-6 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm text-center font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isLogin ? (
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Username, Email, or Mobile Number
              </label>
              <div className="relative">
                <User className="absolute left-3.5 top-3.5 w-5 h-5 text-slate-500" />
                <input
                  type="text"
                  placeholder="Username, email or mobile number"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className={inputClass}
                  required
                />
              </div>
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  Full Name
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-3.5 w-5 h-5 text-slate-500" />
                  <input
                    type="text"
                    placeholder="e.g. Johnson Jose"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={inputClass}
                    maxLength={60}
                    required
                  />
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-200 text-xs leading-relaxed">
                <Sparkles className="w-4 h-4 flex-none mt-0.5 text-blue-400" />
                <span>
                  Your username will be generated from your name (for example{" "}
                  <span className="font-semibold text-blue-100">
                    @johnson-jose
                  </span>
                  ). You can change it from Settings once every 30 days.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  Email <span className="normal-case text-slate-500">(optional)</span>
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-3.5 w-5 h-5 text-slate-500" />
                  <input
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Used to sign in and lets people find you by email.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  Mobile Number <span className="normal-case text-slate-500">(optional)</span>
                </label>
                <div className="relative">
                  <Smartphone className="absolute left-3.5 top-3.5 w-5 h-5 text-slate-500" />
                  <input
                    type="tel"
                    inputMode="tel"
                    placeholder="e.g. +91 98765 43210"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Used to sign in and lets people find you by mobile number.
                </p>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              Password
            </label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-3.5 w-5 h-5 text-slate-500" />
              <input
                type="password"
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 py-3.5 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-semibold rounded-xl shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
          >
            {loading ? (
              <span className="inline-block animate-spin border-2 border-white border-t-transparent rounded-full w-5 h-5" />
            ) : (
              <>
                <span>{isLogin ? "Sign In" : "Create Account"}</span>
                <ArrowRight className="w-5 h-5" />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-slate-800 text-center">
          <p className="text-sm text-slate-400">
            {isLogin ? "Don't have an account?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => {
                setIsLogin(!isLogin);
                setError("");
              }}
              className="text-blue-400 font-semibold hover:underline cursor-pointer ml-1"
            >
              {isLogin ? "Create Account" : "Sign In"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
