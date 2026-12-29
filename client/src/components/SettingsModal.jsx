import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import {
  X,
  ShieldCheck,
  User,
  LogOut,
  Users,
  Smartphone,
  Mail,
  AtSign,
} from "lucide-react";
import { displayName, userHandle, getInitials } from "../lib/format.js";

const USERNAME_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

export default function SettingsModal({
  user,
  token,
  serverURL,
  onSettingsUpdated,
  onClose,
  onLogout,
}) {
  const [name, setName] = useState(displayName(user));
  const [username, setUsername] = useState(user?.username || "");
  const [email, setEmail] = useState(user?.email || "");
  const [mobile, setMobile] = useState(user?.mobileNumber || "");
  const [savingName, setSavingName] = useState(false);
  const [savingUsername, setSavingUsername] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  useEffect(() => {
    setName(displayName(user));
  }, [user?.id, user?.name, user?.username]);

  useEffect(() => {
    setUsername(user?.username || "");
  }, [user?.id, user?.username]);

  useEffect(() => {
    setEmail(user?.email || "");
  }, [user?.id, user?.email]);

  useEffect(() => {
    setMobile(user?.mobileNumber || "");
  }, [user?.id, user?.mobileNumber]);

  const lastChangedAt = user?.usernameLastChangedAt
    ? new Date(user.usernameLastChangedAt)
    : null;
  const nextUsernameChangeAt = lastChangedAt
    ? new Date(lastChangedAt.getTime() + USERNAME_COOLDOWN_MS)
    : null;
  const usernameLocked = nextUsernameChangeAt
    ? nextUsernameChangeAt.getTime() > Date.now()
    : false;

  const friendsOnly = !user?.allowStrangerConnect;

  const handleSaveName = async (e) => {
    e.preventDefault();
    if (savingName) return;

    const cleanName = name.trim().replace(/\s+/g, " ");
    if (cleanName.length < 2 || cleanName.length > 60) {
      toast.error("Enter your full name (2-60 characters).");
      return;
    }
    if (cleanName === displayName(user)) return;

    setSavingName(true);
    try {
      const res = await fetch(`${serverURL}/api/user/settings`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: cleanName }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to update name.");
      }

      onSettingsUpdated?.(data);
      setName(data.user?.name || cleanName);
      toast.success("Name updated.");
    } catch (err) {
      toast.error(err.message || "Failed to update name.");
    } finally {
      setSavingName(false);
    }
  };

  const handleSaveUsername = async (e) => {
    e.preventDefault();
    if (savingUsername || usernameLocked) return;

    const cleanUsername = username.trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9][a-z0-9_.-]{1,22}[a-z0-9]$/.test(cleanUsername)) {
      toast.error(
        "Username must be 3-24 characters, start and end with a letter or number, and can contain letters, numbers, hyphens, underscores and dots."
      );
      return;
    }
    if (cleanUsername === (user?.username || "")) {
      return;
    }

    setSavingUsername(true);
    try {
      const res = await fetch(`${serverURL}/api/user/settings`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ username: cleanUsername }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to update username.");
      }

      onSettingsUpdated?.(data);
      setUsername(data.user?.username || cleanUsername);
      toast.success("Username updated.");
    } catch (err) {
      toast.error(err.message || "Failed to update username.");
    } finally {
      setSavingUsername(false);
    }
  };

  const handleSaveContact = async (e) => {
    e.preventDefault();
    if (savingContact) return;

    const cleanEmail = email.trim();
    const cleanMobile = mobile.trim();

    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      toast.error("Enter a valid email address.");
      return;
    }
    if (cleanMobile) {
      const digits = cleanMobile.replace(/\D/g, "");
      if (digits.length < 7 || digits.length > 15) {
        toast.error("Enter a valid mobile number (7-15 digits).");
        return;
      }
    }

    setSavingContact(true);
    try {
      const res = await fetch(`${serverURL}/api/user/settings`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          email: cleanEmail,
          mobileNumber: cleanMobile,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to save contact details.");
      }

      onSettingsUpdated?.(data);
      setEmail(data.user?.email || "");
      setMobile(data.user?.mobileNumber || "");
      toast.success("Email and mobile number saved.");
    } catch (err) {
      toast.error(err.message || "Failed to save contact details.");
    } finally {
      setSavingContact(false);
    }
  };

  const handleToggleFriendsOnly = async () => {
    if (savingPrivacy) return;

    const nextFriendsOnly = !friendsOnly;
    setSavingPrivacy(true);
    try {
      const res = await fetch(`${serverURL}/api/user/settings`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          allowStrangerConnect: !nextFriendsOnly,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to update messaging privacy.");
      }

      onSettingsUpdated?.(data);
      toast.success(
        nextFriendsOnly
          ? "Friends-only messaging is ON. Only friends can message you."
          : "Friends-only messaging is OFF. Anyone can message you."
      );
    } catch (err) {
      toast.error(err.message || "Failed to update messaging privacy.");
    } finally {
      setSavingPrivacy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl relative text-slate-100 animate-in fade-in zoom-in-95 duration-150">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <h2 className="text-xl font-bold mb-6 flex items-center gap-2">
          <User className="w-6 h-6 text-blue-500" /> Account & Settings
        </h2>

        {/* Profile Card */}
        <div className="bg-slate-800/60 border border-slate-700/50 rounded-2xl p-4 mb-5 flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white font-bold text-xl shadow-lg shadow-blue-500/20 flex-none">
            {getInitials(user)}
          </div>
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-white truncate">
              {displayName(user)}
            </h3>
            <p className="text-xs text-slate-400 truncate">{userHandle(user)}</p>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 mt-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Online
            </span>
            {(user?.email || user?.mobileNumber) && (
              <div className="mt-1.5 space-y-0.5">
                {user?.email && (
                  <p className="text-xs text-slate-400 flex items-center gap-1.5 truncate">
                    <Mail className="w-3.5 h-3.5 flex-none" />
                    <span className="truncate">{user.email}</span>
                  </p>
                )}
                {user?.mobileNumber && (
                  <p className="text-xs text-slate-400 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 flex-none" />
                    {user.mobileNumber}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Full name */}
        <form
          onSubmit={handleSaveName}
          className="bg-slate-800/40 border border-slate-700/50 rounded-2xl p-4 mb-4"
        >
          <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
            <span className="flex items-center gap-1.5">
              <User className="w-3.5 h-3.5" /> Full Name
            </span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={savingName}
              maxLength={60}
              className="flex-1 min-w-0 bg-slate-800/80 border border-slate-700/80 rounded-xl py-2.5 px-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 disabled:opacity-60 disabled:cursor-not-allowed"
              placeholder="e.g. Johnson Jose"
            />
            <button
              type="submit"
              disabled={
                savingName ||
                !name.trim() ||
                name.trim().replace(/\s+/g, " ") === displayName(user)
              }
              className="py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-none"
            >
              {savingName ? "Saving..." : "Save"}
            </button>
          </div>
          <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
            This is your real name shown to friends and in search results.
          </p>
        </form>

        {/* Username */}
        <form
          onSubmit={handleSaveUsername}
          className="bg-slate-800/40 border border-slate-700/50 rounded-2xl p-4 mb-4"
        >
          <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
            <span className="flex items-center gap-1.5">
              <AtSign className="w-3.5 h-3.5" /> Username
            </span>
          </label>
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0 relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm">
                @
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={savingUsername || usernameLocked}
                maxLength={24}
                className="w-full bg-slate-800/80 border border-slate-700/80 rounded-xl py-2.5 pl-7 pr-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 disabled:opacity-60 disabled:cursor-not-allowed"
                placeholder="johnson-jose"
              />
            </div>
            <button
              type="submit"
              disabled={
                savingUsername ||
                usernameLocked ||
                !username.trim() ||
                username.trim().replace(/^@/, "").toLowerCase() ===
                  (user?.username || "")
              }
              className="py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-none"
            >
              {savingUsername ? "Saving..." : "Save"}
            </button>
          </div>
          <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
            {usernameLocked
              ? `You can change your username once every 30 days. Try again on ${nextUsernameChangeAt.toLocaleDateString(
                  undefined,
                  { year: "numeric", month: "short", day: "numeric" }
                )}.`
              : "Your username is generated from your name at signup (e.g. @johnson-jose). You can change it if it is available, once every 30 days."}
          </p>
        </form>

        {/* Email and mobile number */}
        <form
          onSubmit={handleSaveContact}
          className="bg-slate-800/40 border border-slate-700/50 rounded-2xl p-4 mb-4 space-y-3"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              <span className="flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" /> Email Address
              </span>
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full bg-slate-800/80 border border-slate-700/80 rounded-xl py-2.5 px-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
              <span className="flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5" /> Mobile Number
              </span>
            </label>
            <input
              type="tel"
              inputMode="tel"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="e.g. +91 98765 43210"
              className="w-full bg-slate-800/80 border border-slate-700/80 rounded-xl py-2.5 px-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Other people can find you in search using your email or mobile
              number. Leave a field empty to remove it.
            </p>
            <button
              type="submit"
              disabled={savingContact}
              className="py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-none"
            >
              {savingContact ? "Saving..." : "Save"}
            </button>
          </div>
        </form>

        {/* Friends-only messaging switch */}
        <div className="bg-blue-950/30 border border-blue-500/20 rounded-2xl p-4 mb-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <Users className="w-5 h-5 text-blue-400 mt-0.5 flex-none" />
              <div>
                <span className="font-semibold text-blue-300 text-xs block">
                  Friends-only messaging
                </span>
                <p className="text-[11px] text-blue-200/80 leading-relaxed mt-0.5">
                  {friendsOnly
                    ? "ON: Only accepted friends can message you. People outside your friend list cannot start a chat."
                    : "OFF: People outside your friend list can message you too."}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={friendsOnly}
              aria-label="Friends-only messaging"
              onClick={handleToggleFriendsOnly}
              disabled={savingPrivacy}
              className={`relative w-11 h-6 rounded-full transition-colors flex-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                friendsOnly ? "bg-blue-600" : "bg-slate-700"
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                  friendsOnly ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </div>

        {/* E2EE Info Box */}
        <div className="bg-emerald-950/30 border border-emerald-500/20 rounded-2xl p-4 mb-6 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-400 mt-0.5 flex-none" />
          <div className="text-xs text-emerald-200/90 leading-relaxed">
            <span className="font-semibold text-emerald-400 block mb-0.5">
              End-to-End Encryption (E2EE) Active
            </span>
            Messages are encrypted directly on your device using ECDH & AES-256
            GCM. Only you and your chat partner hold the decryption keys.
          </div>
        </div>

        {/* Logout Button */}
        <button
          onClick={onLogout}
          className="w-full py-3 px-4 bg-red-500/10 hover:bg-red-500/20 text-red-400 font-semibold rounded-2xl border border-red-500/20 flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" /> Log Out
        </button>
      </div>
    </div>
  );
}
