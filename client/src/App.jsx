import React, { useState, useEffect, useRef } from "react";
import io from "socket.io-client";
import { toast } from "react-toastify";
import AuthScreen from "./components/AuthScreen.jsx";
import SettingsModal from "./components/SettingsModal.jsx";
import Sidebar from "./components/Sidebar.jsx";
import ChatWindow from "./components/ChatWindow.jsx";
import CallScreen from "./components/CallScreen.jsx";
import { getOrGenerateE2eeKeys } from "./lib/crypto.js";
import { soundManager } from "./lib/sound.js";
import { confirmToast } from "./lib/toast.jsx";
import { displayName } from "./lib/format.js";

const serverURL =
  import.meta.env.VITE_SOCKET_SERVER_URL || "http://localhost:5656";

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("rtc_access_token") || null);
  const [refreshToken, setRefreshToken] = useState(localStorage.getItem("rtc_refresh_token") || null);
  const [currentUser, setCurrentUser] = useState(null);
  const [userE2eeKeys, setUserE2eeKeys] = useState(null);
  const [activePeer, setActivePeer] = useState(null);
  const [socket, setSocket] = useState(null);
  const [onlineUsersMap, setOnlineUsersMap] = useState({});
  const [unreadCounts, setUnreadCounts] = useState({});
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [callState, setCallState] = useState(null); // { type: 'incoming' | 'outgoing' | 'active', peer, isVideo, offer }
  const activePeerRef = useRef(activePeer);
  const callStateRef = useRef(callState);

  useEffect(() => {
    activePeerRef.current = activePeer;
  }, [activePeer]);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  // Notification permission + secure-context sanity check
  useEffect(() => {
    if (!window.isSecureContext) {
      toast.error(
        "This app must be opened over HTTPS or localhost. End-to-end encryption and calls do not work on an insecure address.",
        { autoClose: false, toastId: "insecure-context" }
      );
    }

    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }
  }, []);

  // Token refresh loop & profile fetch
  useEffect(() => {
    if (!token) {
      setCurrentUser(null);
      return;
    }

    async function fetchMe() {
      try {
        let res = await fetch(`${serverURL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        // If access token expired, try refreshing
        if (res.status === 401 && refreshToken) {
          const refreshRes = await fetch(`${serverURL}/api/auth/refresh`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ refreshToken }),
          });

          if (refreshRes.ok) {
            const data = await refreshRes.json();
            localStorage.setItem("rtc_access_token", data.accessToken);
            localStorage.setItem("rtc_refresh_token", data.refreshToken);
            setToken(data.accessToken);
            setRefreshToken(data.refreshToken);

            res = await fetch(`${serverURL}/api/auth/me`, {
              headers: { Authorization: `Bearer ${data.accessToken}` },
            });
          } else {
            handleLogout();
            return;
          }
        }

        if (res.ok) {
          const data = await res.json();
          setCurrentUser(data.user);

          try {
            const keys = await getOrGenerateE2eeKeys(data.user.id);
            setUserE2eeKeys(keys);

            if (keys && keys.publicKeyJwk && JSON.stringify(keys.publicKeyJwk) !== JSON.stringify(data.user.publicKey)) {
              await fetch(`${serverURL}/api/user/settings`, {
                method: "PUT",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ publicKey: keys.publicKeyJwk }),
              });
            }
          } catch (keyErr) {
            console.error("Failed to prepare E2EE keys", keyErr);
            toast.error(
              keyErr?.message ||
                "Encryption keys could not be created. Use HTTPS or localhost."
            );
          }
        } else {
          handleLogout();
        }
      } catch (err) {
        console.error("Failed to fetch profile", err);
      }
    }

    fetchMe();
  }, [token]);

  // Socket connection & online indication
  const currentUserId = currentUser?.id;

  useEffect(() => {
    if (!token || !currentUserId) return;

    const newSocket = io(serverURL, {
      auth: { token },
    });

    setSocket(newSocket);

    newSocket.on("connect", () => {
      console.log("Socket connected:", newSocket.id);
    });

    newSocket.on("online-users-list", (list) => {
      const map = {};
      list.forEach((id) => {
        map[id] = true;
      });
      setOnlineUsersMap(map);
    });

    newSocket.on("user-status", ({ userId, isOnline }) => {
      setOnlineUsersMap((prev) => ({ ...prev, [userId]: isOnline }));
    });

    newSocket.on("receive-message", (msg) => {
      if (!activePeerRef.current || activePeerRef.current.id !== msg.senderId) {
        setUnreadCounts((prev) => ({
          ...prev,
          [msg.senderId]: (prev[msg.senderId] || 0) + 1,
        }));
      }
    });

    newSocket.on("friend-added", ({ peerId }) => {
      setActivePeer((prev) =>
        prev && prev.id === peerId ? { ...prev, isFriend: true } : prev
      );
    });

    newSocket.on("friend-removed", ({ friendId }) => {
      setActivePeer((prev) => (prev && prev.id === friendId ? null : prev));
      setUnreadCounts((prev) => {
        if (!(friendId in prev)) return prev;
        const next = { ...prev };
        delete next[friendId];
        return next;
      });
    });

    newSocket.on("incoming-call", ({ caller, offer, isVideo }) => {
      if (callStateRef.current) {
        newSocket.emit("reject-call", { targetUserId: caller.id });
        toast.info(
          `Missed call from ${displayName(caller)}: you are already in a call.`
        );
        return;
      }

      soundManager.startCallRingtone();
      setCallState({
        type: "incoming",
        peer: caller,
        isVideo,
        offer,
      });

      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(`Incoming ${isVideo ? "Video" : "Voice"} Call`, {
          body: `${displayName(caller)} (@${caller.username}) is calling you...`,
        });
      }
    });

    newSocket.on("call-error", ({ error }) => {
      toast.error(error || "Call could not be started.");
      setCallState(null);
    });

    return () => {
      newSocket.disconnect();
    };
  }, [token, currentUserId]);

  const handleAuthSuccess = (user, accessToken, refToken) => {
    localStorage.setItem("rtc_access_token", accessToken);
    localStorage.setItem("rtc_refresh_token", refToken);
    setToken(accessToken);
    setRefreshToken(refToken);
    setCurrentUser(user);
  };

  const handleLogout = () => {
    localStorage.removeItem("rtc_access_token");
    localStorage.removeItem("rtc_refresh_token");
    setToken(null);
    setRefreshToken(null);
    setCurrentUser(null);
    setActivePeer(null);
    if (socket) socket.disconnect();
    setSocket(null);
  };

  // Mobile/browser back button closes the open chat and returns to the list.
  useEffect(() => {
    const handlePopState = () => {
      setActivePeer(null);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleSelectPeer = (peer) => {
    if (activePeerRef.current?.id !== peer.id) {
      try {
        window.history.pushState({ rtcChatOpen: true }, "");
      } catch {
        // History API can fail in restricted contexts; navigation still works.
      }
    }
    setActivePeer(peer);
    setUnreadCounts((prev) => ({ ...prev, [peer.id]: 0 }));
  };

  const handleBackFromChat = () => {
    if (window.history.state?.rtcChatOpen) {
      window.history.back();
    } else {
      setActivePeer(null);
    }
  };

  const handleStartCall = (peer, isVideo) => {
    setCallState({
      type: "outgoing",
      peer,
      isVideo,
    });
  };

  const handleRemoveFriend = (friend) => {
    if (!friend?.id) return;

    confirmToast({
      title: `Remove ${displayName(friend)}?`,
      message:
        "You will no longer be able to chat or call each other unless you become friends again.",
      confirmLabel: "Remove",
      danger: true,
      onConfirm: async () => {
        try {
          const res = await fetch(`${serverURL}/api/friends/${friend.id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          });
          const data = await res.json();
          if (!res.ok) {
            toast.error(data.error || "Failed to remove friend.");
            return;
          }
          setActivePeer((prev) =>
            prev && prev.id === friend.id ? null : prev
          );
          toast.success(`${displayName(friend)} was removed from your friends.`);
        } catch (err) {
          console.error("Failed to remove friend", err);
          toast.error("Failed to remove friend.");
        }
      },
    });
  };

  if (!token || !currentUser) {
    return <AuthScreen onAuthSuccess={handleAuthSuccess} serverURL={serverURL} />;
  }

  if (callState) {
    return (
      <CallScreen
        callState={callState}
        currentUser={currentUser}
        socket={socket}
        onEndCall={() => setCallState(null)}
      />
    );
  }

  return (
    <div className="w-dvw h-dvh flex bg-slate-950 text-slate-100 overflow-hidden select-none">
      <Sidebar
        currentUser={currentUser}
        activePeer={activePeer}
        onSelectPeer={handleSelectPeer}
        onOpenSettings={() => setIsSettingsOpen(true)}
        serverURL={serverURL}
        token={token}
        socket={socket}
        onlineUsersMap={onlineUsersMap}
        unreadCounts={unreadCounts}
      />

      {activePeer ? (
        <ChatWindow
          activePeer={activePeer}
          currentUser={currentUser}
          userE2eeKeys={userE2eeKeys}
          serverURL={serverURL}
          token={token}
          socket={socket}
          onStartCall={handleStartCall}
          onRemoveFriend={handleRemoveFriend}
          onBack={handleBackFromChat}
          isPeerOnline={onlineUsersMap[activePeer.id] === true}
        />
      ) : (
        <div className="hidden md:flex flex-1 flex-col items-center justify-center bg-slate-950 p-6 text-center">
          <div className="w-20 h-20 rounded-3xl bg-blue-600/10 border border-blue-500/20 flex items-center justify-center text-blue-400 mb-4 shadow-xl">
            <svg
              className="w-10 h-10"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
              />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-white mb-2">
            Welcome to SecureRTC Chat & Call
          </h2>
          <p className="text-sm text-slate-400 max-w-sm">
            Search for a user and send a friend request. Once it is accepted,
            you can chat and make secure calls.
          </p>
        </div>
      )}

      {isSettingsOpen && (
        <SettingsModal
          user={currentUser}
          token={token}
          serverURL={serverURL}
          onSettingsUpdated={(data) => {
            if (data?.user) {
              setCurrentUser((prev) => ({ ...prev, ...data.user }));
            }
            if (data?.accessToken && data?.refreshToken) {
              localStorage.setItem("rtc_access_token", data.accessToken);
              localStorage.setItem("rtc_refresh_token", data.refreshToken);
              setToken(data.accessToken);
              setRefreshToken(data.refreshToken);
            }
          }}
          onClose={() => setIsSettingsOpen(false)}
          onLogout={handleLogout}
        />
      )}
    </div>
  );
}
