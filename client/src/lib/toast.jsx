import React from "react";
import { toast } from "react-toastify";

/**
 * Shows a non-blocking confirmation toast instead of window.confirm.
 */
export function confirmToast({
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  onConfirm,
}) {
  return toast.warn(
    ({ closeToast }) => (
      <div className="space-y-3">
        <div>
          <p className="text-sm font-semibold text-white">{title}</p>
          {message && (
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              {message}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={closeToast}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-100 cursor-pointer transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              closeToast();
              onConfirm?.();
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg text-white cursor-pointer transition-colors ${
              danger
                ? "bg-red-600 hover:bg-red-500"
                : "bg-blue-600 hover:bg-blue-500"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    ),
    {
      autoClose: false,
      closeOnClick: false,
      draggable: false,
      closeButton: false,
    }
  );
}
