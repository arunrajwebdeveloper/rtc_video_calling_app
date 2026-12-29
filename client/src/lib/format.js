// Formats a number of seconds as MM:SS (or H:MM:SS for calls over an hour).
export function formatClock(totalSeconds) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatDuration(totalSeconds) {
  return formatClock(totalSeconds);
}

// Real name shown in the UI, with the username as a fallback for old accounts.
export function displayName(user) {
  return (user?.name || user?.username || "").trim();
}

// Handle shown below/next to the name, e.g. "@johnson-jose".
export function userHandle(user) {
  return user?.username ? `@${user.username}` : "";
}

export function getInitials(user) {
  const name = displayName(user);
  if (!name) return "U";
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.substring(0, 2).toUpperCase();
}
