import React from "react";
import { ShieldCheck, Loader2, RefreshCw, LogOut } from "lucide-react";

export default function SessionRestoreScreen({
  status,
  error,
  onRetry,
  onLogout,
}) {
  return (
    <div className="w-dvw h-dvh flex bg-slate-950 text-slate-100 items-center justify-center p-4">
      <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl text-center">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center shadow-lg shadow-blue-500/25 mb-4">
          <ShieldCheck className="w-8 h-8 text-white" />
        </div>
        <h1 className="text-xl font-bold tracking-tight text-white">
          SecureRTC Chat &amp; Call
        </h1>

        {error ? (
          <>
            <p className="text-sm text-red-300 mt-4 leading-relaxed">{error}</p>
            <div className="flex flex-col sm:flex-row gap-2 mt-6">
              <button
                type="button"
                onClick={onRetry}
                className="flex-1 py-3 px-4 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-4 h-4" /> Retry
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="flex-1 py-3 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <LogOut className="w-4 h-4" /> Log in again
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-center gap-2 text-sm text-slate-300 mt-4">
              <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
              <span>{status || "Restoring your session..."}</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
              You stay logged in across refreshes. This can take a few extra
              seconds if the server is starting up.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
