import React, { useState, useEffect, useRef } from "react";
import {
  Phone,
  Video,
  Send,
  Lock,
  LockKeyhole,
  UserMinus,
  AlertCircle,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  Smile,
  ArrowLeft,
} from "lucide-react";
import {
  encryptText,
  decryptText,
  getDerivedSharedKey,
} from "../lib/crypto.js";
import EmojiPicker from "./EmojiPicker.jsx";
import { soundManager } from "../lib/sound.js";
import {
  formatDuration,
  displayName,
  userHandle,
  getInitials,
} from "../lib/format.js";

function getCallLogInfo(log, currentUserId) {
  const isMeCaller = String(log.callerId) === String(currentUserId);
  let label = "Failed";
  let failed = true;

  switch (log.status) {
    case "completed":
      label = isMeCaller ? "Outgoing" : "Incoming";
      failed = false;
      break;
    case "missed":
      label = isMeCaller ? "No answer" : "Missed";
      break;
    case "declined":
      label = isMeCaller ? "Declined" : "You declined";
      break;
    case "cancelled":
      label = isMeCaller ? "Cancelled" : "Missed";
      break;
    case "no-answer":
      label = isMeCaller ? "No answer" : "Missed";
      break;
    default:
      label = "Failed";
  }

  return { isMeCaller, label, failed };
}

export default function ChatWindow({
  activePeer,
  currentUser,
  userE2eeKeys,
  serverURL,
  token,
  socket,
  onStartCall,
  onRemoveFriend,
  onBack,
  isPeerOnline,
}) {
  const [messages, setMessages] = useState([]);
  const [callLogs, setCallLogs] = useState([]);
  const [inputText, setInputText] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sharedKey, setSharedKey] = useState(null);
  const [isTyping, setIsTyping] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [sendError, setSendError] = useState("");
  const [keyWarning, setKeyWarning] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const messagesRef = useRef([]);
  const sharedKeyRef = useRef(null);
  const inputRef = useRef(null);
  const emojiWrapperRef = useRef(null);
  const currentUserId = currentUser?.id;
  const isFriend = activePeer?.isFriend !== false;
  const canCall = isFriend && isPeerOnline;

  const KEY_UNAVAILABLE = "[Encrypted Message - Key Unavailable]";

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    sharedKeyRef.current = sharedKey;
  }, [sharedKey]);

  useEffect(() => {
    let cancelled = false;

    async function initKey() {
      sharedKeyRef.current = null;
      setSharedKey(null);

      if (!activePeer || !userE2eeKeys?.privateKey || !activePeer.publicKey) {
        return;
      }
      try {
        const key = await getDerivedSharedKey(
          userE2eeKeys.privateKey,
          activePeer.publicKey,
          activePeer.id,
        );
        if (!cancelled && key) {
          sharedKeyRef.current = key;
          setSharedKey(key);
        }
      } catch (err) {
        console.error("Failed to derive shared key", err);
      }
    }
    initKey();

    return () => {
      cancelled = true;
    };
  }, [activePeer, userE2eeKeys]);

  useEffect(() => {
    if (!activePeer || !token) return;
    let cancelled = false;

    async function loadHistory() {
      setLoadingHistory(true);
      setHistoryError("");
      setSendError("");
      setKeyWarning("");
      setMessages([]);
      setCallLogs([]);
      setIsTyping(false);
      try {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

        const fetchConversation = async () => {
          const res = await fetch(
            `${serverURL}/api/messages/${activePeer.id}`,
            {
              headers: { Authorization: `Bearer ${token}` },
            },
          );
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            return {
              error: errData.error || "Unable to load this conversation.",
            };
          }
          return { data: await res.json() };
        };

        let result = await fetchConversation();
        if (cancelled) return;

        // A brand-new account may not have uploaded its encryption key yet.
        // Retry briefly instead of permanently showing "Key Unavailable".
        let retries = 0;
        while (
          !result.error &&
          !result.data?.peerPublicKey &&
          !activePeer.publicKey &&
          userE2eeKeys?.privateKey &&
          retries < 3
        ) {
          await sleep(1000);
          if (cancelled) return;
          result = await fetchConversation();
          if (cancelled) return;
          retries += 1;
        }

        if (result.error) {
          setHistoryError(result.error);
          return;
        }

        const data = result.data;

        // Prefer the key stored on the server right now. The peer object in
        // the sidebar can be stale (e.g. they logged in and uploaded their
        // key after the friends list was fetched), which made decryption
        // fall back to "Key Unavailable".
        const peerKey = data.peerPublicKey || activePeer.publicKey;
        let key = sharedKeyRef.current;

        if (userE2eeKeys?.privateKey && peerKey) {
          const derived = await getDerivedSharedKey(
            userE2eeKeys.privateKey,
            peerKey,
            activePeer.id,
          );
          if (derived) {
            key = derived;
            sharedKeyRef.current = derived;
            setSharedKey(derived);
          }
        }

        const decryptedList = await Promise.all(
          (data.messages || []).map(async (msg) => {
            let text;
            if (msg.isE2ee && msg.iv) {
              text = key
                ? await decryptText(msg.ciphertext, msg.iv, key)
                : KEY_UNAVAILABLE;
            } else {
              text = msg.ciphertext;
            }
            return { ...msg, text };
          }),
        );

        if (!cancelled) {
          const stillLocked = decryptedList.some(
            (msg) =>
              msg.isE2ee &&
              (msg.text === KEY_UNAVAILABLE ||
                msg.text === "[Decryption Error]"),
          );
          setKeyWarning(
            stillLocked && userE2eeKeys
              ? `This conversation could not be decrypted with the current browser key. Make sure ${displayName(activePeer)}'s key is uploaded (they must log in), and avoid using the same account in two browsers.`
              : "",
          );
          setMessages(decryptedList);
          setCallLogs(data.callLogs || []);
        }
      } catch (err) {
        console.error("Error loading chat history", err);
        if (!cancelled) setHistoryError("Unable to load this conversation.");
      } finally {
        if (!cancelled) setLoadingHistory(false);
      }
    }

    loadHistory();

    return () => {
      cancelled = true;
    };
  }, [activePeer, token, serverURL, userE2eeKeys]);

  // Re-decrypt anything that was rendered before the shared key was ready.
  useEffect(() => {
    if (!sharedKey) return;
    let cancelled = false;

    async function reDecrypt() {
      const current = messagesRef.current;
      if (!current.length) return;

      const needsReDecrypt = current.some(
        (msg) =>
          msg.isE2ee &&
          msg.iv &&
          (!msg.text ||
            msg.text === KEY_UNAVAILABLE ||
            msg.text === "[Decryption Error]"),
      );
      if (!needsReDecrypt) return;

      const updated = await Promise.all(
        current.map(async (msg) => {
          if (
            msg.isE2ee &&
            msg.iv &&
            (!msg.text ||
              msg.text === KEY_UNAVAILABLE ||
              msg.text === "[Decryption Error]")
          ) {
            const text = await decryptText(msg.ciphertext, msg.iv, sharedKey);
            return text === msg.text ? msg : { ...msg, text };
          }
          return msg;
        }),
      );

      if (!cancelled) {
        setMessages(updated);
        const stillLocked = updated.some(
          (msg) =>
            msg.isE2ee &&
            (msg.text === KEY_UNAVAILABLE || msg.text === "[Decryption Error]"),
        );
        setKeyWarning(
          stillLocked
            ? `Some messages were encrypted with a different key. This usually happens when the same account is used in two browsers. New messages will work normally.`
            : "",
        );
      }
    }
    reDecrypt();

    return () => {
      cancelled = true;
    };
  }, [sharedKey]);

  useEffect(() => {
    if (!socket || !activePeer) return;

    const handleReceiveMessage = async (msg) => {
      if (msg.senderId === activePeer.id || msg.receiverId === activePeer.id) {
        let text = msg.ciphertext;
        if (msg.isE2ee && msg.iv) {
          text = await decryptText(
            msg.ciphertext,
            msg.iv,
            sharedKeyRef.current,
          );
        }
        setMessages((prev) => [...prev, { ...msg, text }]);
        soundManager.playMessagePop();

        // Browser Native Notification
        if (
          document.hidden &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          new Notification(`New message from ${displayName(activePeer)}`, {
            body: text.startsWith("[") ? "New encrypted message" : text,
          });
        }
      }
    };

    const handleTyping = ({ senderId, isTyping: typingStatus }) => {
      if (senderId === activePeer.id) {
        setIsTyping(typingStatus);
      }
    };

    const handleMessageSent = (msg) => {
      if (msg.receiverId !== activePeer.id) return;
      setSendError("");
      setMessages((prev) =>
        prev.map((m) =>
          m._id === msg.clientId ? { ...msg, text: m.text, _id: msg._id } : m,
        ),
      );
    };

    const handleMessageError = ({ clientId, error }) => {
      if (clientId) {
        setMessages((prev) => prev.filter((m) => m._id !== clientId));
      }
      setSendError(error || "Message could not be sent.");
    };

    const handleCallLog = (log) => {
      if (!log || !activePeer) return;
      const callerId = String(log.callerId || "");
      const receiverId = String(log.receiverId || "");
      const belongsToConversation =
        (callerId === String(currentUserId) &&
          receiverId === String(activePeer.id)) ||
        (callerId === String(activePeer.id) &&
          receiverId === String(currentUserId));
      if (!belongsToConversation) return;

      setCallLogs((prev) => {
        if (log._id && prev.some((item) => item._id === log._id)) return prev;
        return [...prev, log];
      });
    };

    socket.on("receive-message", handleReceiveMessage);
    socket.on("user-typing", handleTyping);
    socket.on("message-sent", handleMessageSent);
    socket.on("message-error", handleMessageError);
    socket.on("call-log", handleCallLog);

    return () => {
      socket.off("receive-message", handleReceiveMessage);
      socket.off("user-typing", handleTyping);
      socket.off("message-sent", handleMessageSent);
      socket.off("message-error", handleMessageError);
      socket.off("call-log", handleCallLog);
    };
  }, [socket, activePeer, currentUserId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  useEffect(() => {
    setShowEmojiPicker(false);
  }, [activePeer?.id]);

  useEffect(() => {
    if (!showEmojiPicker) return;

    const handlePointerDown = (e) => {
      if (
        emojiWrapperRef.current &&
        !emojiWrapperRef.current.contains(e.target)
      ) {
        setShowEmojiPicker(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setShowEmojiPicker(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showEmojiPicker]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    soundManager.init();
    if (!inputText.trim() || !activePeer) return;
    if (!socket) {
      setSendError("Still connecting. Please try again in a moment.");
      return;
    }
    if (!sharedKey) {
      setSendError(
        "Encryption keys are not ready yet. Please wait a moment and try again.",
      );
      return;
    }

    const plainText = inputText.trim();
    setInputText("");
    setSendError("");

    try {
      const encrypted = await encryptText(plainText, sharedKey);
      const clientId = `temp_${Date.now()}_${Math.random().toString(36).slice(2)}`;

      const tempMsg = {
        _id: clientId,
        senderId: currentUser.id,
        receiverId: activePeer.id,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        isE2ee: true,
        text: plainText,
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, tempMsg]);

      socket.emit("send-message", {
        receiverId: activePeer.id,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        isE2ee: true,
        clientId,
      });

      socket.emit("typing", { receiverId: activePeer.id, isTyping: false });
    } catch (err) {
      console.error("Failed to send message", err);
      setSendError("Failed to encrypt or send the message.");
    }
  };

  const notifyTyping = () => {
    if (!socket || !activePeer) return;

    socket.emit("typing", { receiverId: activePeer.id, isTyping: true });

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit("typing", { receiverId: activePeer.id, isTyping: false });
    }, 1500);
  };

  const handleInputChange = (e) => {
    setInputText(e.target.value);
    notifyTyping();
  };

  const handleEmojiSelect = (emoji) => {
    const input = inputRef.current;
    const start = input?.selectionStart ?? inputText.length;
    const end = input?.selectionEnd ?? inputText.length;
    const nextText = inputText.slice(0, start) + emoji + inputText.slice(end);
    const caret = start + emoji.length;

    setInputText(nextText);
    notifyTyping();

    requestAnimationFrame(() => {
      if (!input) return;
      input.focus();
      input.setSelectionRange(caret, caret);
    });
  };

  const timeline = [
    ...messages.map((msg) => ({
      kind: "message",
      item: msg,
      sortTime: new Date(msg.timestamp).getTime() || 0,
    })),
    ...callLogs.map((log) => ({
      kind: "call",
      item: log,
      sortTime: new Date(log.startedAt).getTime() || 0,
    })),
  ].sort((a, b) => a.sortTime - b.sortTime);

  return (
    <div className="flex-1 min-w-0 w-full flex flex-col h-full bg-slate-950 relative overflow-hidden select-none">
      <div className="p-3 md:p-4 border-b border-slate-800 bg-slate-900/90 flex items-center justify-between gap-2 backdrop-blur-md z-10">
        <div className="flex items-center gap-2 md:gap-3 min-w-0 flex-1">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="md:hidden p-2 -ml-1 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors flex-none"
              title="Back to chats"
              aria-label="Back to chats"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div className="relative flex-none">
            <div className="w-10 h-10 rounded-2xl bg-linear-to-tr from-blue-600 to-indigo-500 flex items-center justify-center font-bold text-sm text-white shadow-md shadow-blue-500/20">
              {getInitials(activePeer)}
            </div>
            <span
              className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-slate-900 ${
                isPeerOnline ? "bg-emerald-500" : "bg-slate-500"
              }`}
            />
          </div>

          <div className="min-w-0">
            <h2 className="font-bold text-base text-white flex items-center gap-2 min-w-0">
              <span className="truncate">{displayName(activePeer)}</span>
              <span className="text-xs font-medium text-slate-400 truncate hidden sm:inline">
                {userHandle(activePeer)}
              </span>
            </h2>
            <div className="flex items-center gap-2 text-xs flex-wrap">
              <span className="text-slate-400">
                {isPeerOnline ? "Online" : "Offline"}
              </span>
              {!isFriend && (
                <>
                  <span className="text-slate-600">•</span>
                  <span className="text-amber-300 font-medium text-[11px]">
                    Not friends
                  </span>
                </>
              )}
              <span className="text-slate-600">•</span>
              <span className="text-emerald-400 flex items-center gap-1 font-medium text-[11px] bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                <Lock className="w-3 h-3" /> E2EE
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 md:gap-2 flex-none">
          {isFriend && onRemoveFriend && (
            <button
              onClick={() => onRemoveFriend(activePeer)}
              className="p-2.5 md:p-3 bg-slate-800 hover:bg-red-500/20 text-slate-400 hover:text-red-400 rounded-2xl cursor-pointer transition-colors"
              title="Remove friend"
            >
              <UserMinus className="w-5 h-5" />
            </button>
          )}
          <button
            onClick={() => {
              if (!canCall) return;
              soundManager.init();
              onStartCall(activePeer, false);
            }}
            disabled={!canCall}
            className="p-2.5 md:p-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-2xl cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            title={
              !isFriend
                ? "Become friends to start a call"
                : isPeerOnline
                  ? "Start Voice Call"
                  : "User is offline"
            }
          >
            <Phone className="w-5 h-5" />
          </button>
          <button
            onClick={() => {
              if (!canCall) return;
              soundManager.init();
              onStartCall(activePeer, true);
            }}
            disabled={!canCall}
            className="p-2.5 md:p-3 bg-blue-600 hover:bg-blue-500 text-white rounded-2xl shadow-lg shadow-blue-600/30 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            title={
              !isFriend
                ? "Become friends to start a call"
                : isPeerOnline
                  ? "Start Video Call"
                  : "User is offline"
            }
          >
            <Video className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {keyWarning && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
            <AlertCircle className="w-4 h-4 flex-none mt-0.5" />
            <span>{keyWarning}</span>
          </div>
        )}

        {loadingHistory ? (
          <div className="text-center py-10 text-slate-500 text-xs">
            Loading encrypted conversation...
          </div>
        ) : historyError ? (
          <div className="text-center py-12 px-4 text-amber-300 text-xs">
            <AlertCircle className="w-8 h-8 mx-auto mb-2 opacity-70" />
            {historyError}
          </div>
        ) : timeline.length === 0 ? (
          <div className="text-center py-12 px-4 text-slate-500 text-xs">
            <LockKeyhole className="w-8 h-8 mx-auto mb-2 opacity-30 text-emerald-400" />
            Messages are end-to-end encrypted. Say hello to{" "}
            {displayName(activePeer)}!
          </div>
        ) : (
          timeline.map((entry, idx) => {
            if (entry.kind === "call") {
              const log = entry.item;
              const { isMeCaller, label, failed } = getCallLogInfo(
                log,
                currentUserId,
              );
              const timeStr = new Date(log.startedAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              });
              const isMissed =
                log.status === "missed" || log.status === "no-answer";
              const CallIcon = isMissed
                ? PhoneMissed
                : isMeCaller
                  ? PhoneOutgoing
                  : PhoneIncoming;

              return (
                <div
                  key={`call_${log._id || idx}`}
                  className="flex justify-center"
                >
                  <div className="flex items-center gap-3 bg-slate-900/80 border border-slate-800 rounded-2xl px-3.5 py-2 max-w-[90%] shadow-sm">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center flex-none ${
                        failed
                          ? "bg-red-500/15 text-red-400"
                          : "bg-emerald-500/15 text-emerald-400"
                      }`}
                    >
                      <CallIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                        <span>{log.isVideo ? "Video call" : "Voice call"}</span>
                        <span
                          className={
                            failed ? "text-red-400" : "text-emerald-400"
                          }
                        >
                          • {label}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                        <span>{timeStr}</span>
                        {log.status === "completed" && (
                          <>
                            <span>•</span>
                            <span>{formatDuration(log.duration)}</span>
                          </>
                        )}
                      </div>
                    </div>
                    {onStartCall && isPeerOnline && isFriend && (
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.init();
                          onStartCall(activePeer, log.isVideo);
                        }}
                        title={
                          log.isVideo
                            ? "Call again (video)"
                            : "Call again (voice)"
                        }
                        className="ml-1 p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-blue-400 cursor-pointer transition-colors flex-none"
                      >
                        {log.isVideo ? (
                          <Video className="w-3.5 h-3.5" />
                        ) : (
                          <Phone className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            }

            const msg = entry.item;
            const isMe = msg.senderId === currentUser.id;
            const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            });

            return (
              <div
                key={msg._id || idx}
                className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-sm font-normal leading-relaxed relative shadow-md ${
                    isMe
                      ? "bg-blue-600 text-white rounded-br-none"
                      : "bg-slate-800 text-slate-100 rounded-bl-none border border-slate-700/50"
                  }`}
                >
                  <p className="whitespace-pre-wrap wrap-break-word">
                    {msg.text}
                  </p>
                  <div
                    className={`flex items-center gap-1 text-[10px] mt-1 ${
                      isMe ? "text-blue-200 justify-end" : "text-slate-400"
                    }`}
                  >
                    {msg.isE2ee && (
                      <Lock className="w-2.5 h-2.5 text-emerald-400" />
                    )}
                    <span>{timeStr}</span>
                  </div>
                </div>
              </div>
            );
          })
        )}

        {isTyping && (
          <div className="flex items-center gap-2 text-xs text-slate-400 italic font-medium px-2 py-1">
            <span className="w-2 h-2 bg-blue-500 rounded-full animate-ping" />
            {displayName(activePeer)} is typing...
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {sendError && (
        <div className="px-4 py-2 text-xs text-red-300 bg-red-500/10 border-t border-red-500/20 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-none" />
          {sendError}
        </div>
      )}

      <form
        onSubmit={handleSendMessage}
        className="p-3 border-t border-slate-800 bg-slate-900/90 flex items-center gap-2"
      >
        <div className="relative flex-1 min-w-0">
          <input
            ref={inputRef}
            type="text"
            placeholder={`Type an encrypted message to ${displayName(activePeer)}...`}
            value={inputText}
            onChange={handleInputChange}
            className="w-full bg-slate-800/80 border border-slate-700/60 rounded-2xl py-3 pl-4 pr-12 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
          />
          <div
            ref={emojiWrapperRef}
            className="absolute right-1.5 top-1/2 -translate-y-1/2"
          >
            <button
              type="button"
              onClick={() => setShowEmojiPicker((open) => !open)}
              title="Insert emoji"
              aria-label="Insert emoji"
              aria-expanded={showEmojiPicker}
              className={`p-2 rounded-xl cursor-pointer transition-colors ${
                showEmojiPicker
                  ? "bg-blue-600/25 text-blue-300"
                  : "text-slate-400 hover:text-amber-300 hover:bg-slate-700/60"
              }`}
            >
              <Smile className="w-5 h-5" />
            </button>
            {showEmojiPicker && (
              <EmojiPicker
                onSelect={handleEmojiSelect}
                onClose={() => {
                  setShowEmojiPicker(false);
                  inputRef.current?.focus();
                }}
              />
            )}
          </div>
        </div>
        <button
          type="submit"
          disabled={!inputText.trim()}
          className="p-3 bg-blue-600 hover:bg-blue-500 text-white rounded-2xl shadow-lg shadow-blue-600/30 cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed flex-none"
        >
          <Send className="w-5 h-5" />
        </button>
      </form>
    </div>
  );
}
