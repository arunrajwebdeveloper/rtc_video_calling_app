import React, { useState, useEffect, useRef } from "react";
import { toast } from "react-toastify";
import {
  MessageSquare,
  Search,
  UserPlus,
  Settings,
  Shield,
  Check,
  X,
  User,
  Clock,
  Smartphone,
  Mail,
} from "lucide-react";
import { displayName, userHandle, getInitials } from "../lib/format.js";

export default function Sidebar({
  currentUser,
  activePeer,
  onSelectPeer,
  onOpenSettings,
  serverURL,
  token,
  socket,
  onlineUsersMap,
  unreadCounts,
}) {
  const [activeTab, setActiveTab] = useState("chats"); // 'chats' | 'search' | 'requests'
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [friendsList, setFriendsList] = useState([]);
  const [requests, setRequests] = useState({ incoming: [], outgoing: [] });
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const [searchNonce, setSearchNonce] = useState(0);
  const friendsListRef = useRef([]);

  useEffect(() => {
    friendsListRef.current = friendsList;
  }, [friendsList]);

  const fetchFriends = async () => {
    try {
      const res = await fetch(`${serverURL}/api/friends/list`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setFriendsList(data.friends || []);
      }
    } catch (e) {
      console.error("Error fetching friends:", e);
    }
  };

  const fetchRequests = async () => {
    try {
      const res = await fetch(`${serverURL}/api/friends/requests`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setRequests(data);
      }
    } catch (e) {
      console.error("Error fetching requests:", e);
    }
  };

  useEffect(() => {
    if (token) {
      fetchFriends();
      fetchRequests();
    }
  }, [token]);

  useEffect(() => {
    if (!socket) return;

    const refreshLists = () => {
      fetchFriends();
      fetchRequests();
      setSearchNonce((n) => n + 1);
    };

    const handleRequestReceived = (req) => {
      setRequests((prev) => {
        if (prev.incoming.some((r) => r.id === req.id)) return prev;
        return { ...prev, incoming: [req, ...prev.incoming] };
      });
      setSearchNonce((n) => n + 1);
    };

    const handleRequestResponse = () => {
      refreshLists();
    };

    // A non-friend may start a new conversation when allowed; refresh the chat
    // list so their chat card appears.
    const handleIncomingMessage = (msg) => {
      if (!msg?.senderId) return;
      if (!friendsListRef.current.some((f) => f.id === msg.senderId)) {
        fetchFriends();
      }
    };

    // After sending the first message to a non-friend, add their chat card too.
    const handleSentMessage = (msg) => {
      if (!msg?.receiverId) return;
      if (!friendsListRef.current.some((f) => f.id === msg.receiverId)) {
        fetchFriends();
      }
    };

    socket.on("friend-request-received", handleRequestReceived);
    socket.on("friend-request-response", handleRequestResponse);
    socket.on("friend-request-cancelled", refreshLists);
    socket.on("friend-added", refreshLists);
    socket.on("friend-removed", refreshLists);
    socket.on("receive-message", handleIncomingMessage);
    socket.on("message-sent", handleSentMessage);

    return () => {
      socket.off("friend-request-received", handleRequestReceived);
      socket.off("friend-request-response", handleRequestResponse);
      socket.off("friend-request-cancelled", refreshLists);
      socket.off("friend-added", refreshLists);
      socket.off("friend-removed", refreshLists);
      socket.off("receive-message", handleIncomingMessage);
      socket.off("message-sent", handleSentMessage);
    };
  }, [socket]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingSearch(true);
      try {
        const res = await fetch(
          `${serverURL}/api/users/search?q=${encodeURIComponent(
            searchQuery.trim(),
          )}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.users || []);
        }
      } catch (e) {
        console.error("Search error:", e);
      } finally {
        setLoadingSearch(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, token, serverURL, searchNonce]);

  const handleSendFriendRequest = async (targetUserId) => {
    try {
      const res = await fetch(`${serverURL}/api/friends/request`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ targetUserId }),
      });
      const data = await res.json();
      if (res.ok) {
        const autoAccepted = !!data.autoAccepted;
        setActionMessage(
          autoAccepted ? "You are now friends!" : "Friend request sent!",
        );
        setTimeout(() => setActionMessage(""), 3000);
        fetchRequests();
        if (autoAccepted) fetchFriends();
        setSearchResults((prev) =>
          prev.map((u) =>
            u.id === targetUserId
              ? {
                  ...u,
                  isFriend: autoAccepted ? true : u.isFriend,
                  pendingReqStatus: autoAccepted ? null : "sent",
                  requestId: autoAccepted
                    ? null
                    : data.request?._id || u.requestId,
                }
              : u,
          ),
        );
      } else {
        toast.error(data.error || "Failed to send request.");
      }
    } catch (e) {
      console.error(e);
      toast.error("Failed to send friend request.");
    }
  };

  const handleRespondRequest = async (requestId, action, targetUserId) => {
    try {
      const res = await fetch(`${serverURL}/api/friends/respond`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ requestId, action }),
      });
      const data = await res.json();
      if (res.ok) {
        fetchRequests();
        fetchFriends();
        setSearchResults((prev) =>
          prev.map((u) =>
            u.id === targetUserId
              ? {
                  ...u,
                  isFriend: action === "accept" ? true : u.isFriend,
                  pendingReqStatus: null,
                  requestId: null,
                }
              : u,
          ),
        );
        setActionMessage(
          action === "accept"
            ? "Friend request accepted!"
            : "Friend request rejected.",
        );
        setTimeout(() => setActionMessage(""), 3000);
      } else {
        toast.error(data.error || "Failed to respond to request.");
      }
    } catch (e) {
      console.error(e);
      toast.error("Failed to respond to friend request.");
    }
  };

  const handleCancelRequest = async (requestId, targetUserId) => {
    if (!requestId) return;
    try {
      const res = await fetch(`${serverURL}/api/friends/request/${requestId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        fetchRequests();
        setSearchResults((prev) =>
          prev.map((u) =>
            u.id === targetUserId
              ? { ...u, pendingReqStatus: null, requestId: null }
              : u,
          ),
        );
        setActionMessage("Friend request cancelled.");
        setTimeout(() => setActionMessage(""), 3000);
      } else {
        toast.error(data.error || "Failed to cancel request.");
      }
    } catch (e) {
      console.error(e);
      toast.error("Failed to cancel friend request.");
    }
  };

  return (
    <div
      className={`${
        activePeer ? "hidden md:flex" : "flex"
      } w-full md:w-80 lg:w-96 bg-slate-900 border-r border-slate-800 flex-col h-full select-none flex-none`}
    >
      <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/85">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white font-bold text-sm shadow-md shadow-blue-500/20 relative flex-none">
            {getInitials(currentUser)}
            <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 rounded-full border-2 border-slate-900" />
          </div>
          <div className="min-w-0">
            <h2 className="font-bold text-sm text-white leading-tight truncate">
              {displayName(currentUser)}
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              {userHandle(currentUser)}
            </p>
            <span className="text-[11px] text-slate-400 flex items-center gap-1">
              <Shield className="w-3 h-3 text-emerald-400" /> E2EE Active
            </span>
          </div>
        </div>
        <button
          onClick={onOpenSettings}
          className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
          title="Settings"
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>

      {actionMessage && (
        <div className="bg-emerald-500/10 border-b border-emerald-500/20 text-emerald-400 text-xs px-4 py-2 font-medium text-center">
          {actionMessage}
        </div>
      )}

      <div className="p-3 border-b border-slate-800 space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search by name, @username, email or mobile..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (e.target.value.trim() && activeTab !== "search") {
                setActiveTab("search");
              }
            }}
            className="w-full bg-slate-800/80 border border-slate-700/60 rounded-xl py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
          />
        </div>

        <div className="grid grid-cols-3 gap-1 bg-slate-800/60 p-1 rounded-xl">
          <button
            onClick={() => setActiveTab("chats")}
            className={`py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === "chats"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Chats</span>
          </button>
          <button
            onClick={() => setActiveTab("search")}
            className={`py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === "search"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search</span>
          </button>
          <button
            onClick={() => setActiveTab("requests")}
            className={`py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 relative cursor-pointer ${
              activeTab === "requests"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Requests</span>
            {requests.incoming.length > 0 && (
              <span className="w-4 h-4 bg-red-500 text-white font-bold text-[10px] rounded-full flex items-center justify-center">
                {requests.incoming.length}
              </span>
            )}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {activeTab === "chats" && (
          <div>
            {friendsList.length === 0 ? (
              <div className="text-center py-10 px-4 text-slate-500 text-xs">
                <User className="w-8 h-8 mx-auto mb-2 opacity-40" />
                No friends or active chats yet. Use Search to find users!
              </div>
            ) : (
              friendsList.map((friend) => {
                const isOnline = onlineUsersMap[friend.id] === true;
                const isSelected = activePeer?.id === friend.id;
                const unread = unreadCounts[friend.id] || 0;

                return (
                  <div
                    key={friend.id}
                    onClick={() => onSelectPeer(friend)}
                    className={`flex items-center justify-between p-3 rounded-2xl cursor-pointer transition-all ${
                      isSelected
                        ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20"
                        : "hover:bg-slate-800/60 text-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-3 overflow-hidden">
                      <div className="relative flex-none">
                        <div
                          className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-sm ${
                            isSelected
                              ? "bg-white/20 text-white"
                              : "bg-slate-800 text-slate-200 border border-slate-700/50"
                          }`}
                        >
                          {getInitials(friend)}
                        </div>
                        <span
                          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 ${
                            isSelected ? "border-blue-600" : "border-slate-900"
                          } ${isOnline ? "bg-emerald-500" : "bg-slate-500"}`}
                        />
                      </div>
                      <div className="truncate">
                        <h3 className="font-semibold text-sm truncate">
                          {displayName(friend)}
                        </h3>
                        {/* <p className="text-[11px] text-slate-400 truncate">
                          {userHandle(friend)}
                        </p> */}
                        <p
                          className={`text-xs truncate ${
                            isSelected ? "text-blue-100" : "text-slate-400"
                          }`}
                        >
                          {friend.isFriend === false
                            ? `${isOnline ? "Online" : "Offline"} • Not a friend`
                            : isOnline
                              ? "Online"
                              : "Offline"}
                        </p>
                      </div>
                    </div>

                    {unread > 0 && (
                      <span className="w-5 h-5 bg-red-500 text-white text-[11px] font-bold rounded-full flex items-center justify-center flex-none">
                        {unread}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === "search" && (
          <div>
            {loadingSearch ? (
              <div className="text-center py-8 text-slate-500 text-xs">
                Searching users...
              </div>
            ) : searchResults.length === 0 ? (
              <div className="text-center py-8 text-slate-500 text-xs px-4">
                {searchQuery
                  ? "No users matching your search."
                  : "Type a name, @username, email, or mobile number above to search for people."}
              </div>
            ) : (
              searchResults.map((user) => {
                const isOnline = onlineUsersMap[user.id] === true;

                return (
                  <div
                    key={user.id}
                    className="p-3 bg-slate-800/40 border border-slate-800 rounded-2xl flex items-center justify-between gap-2 mb-2"
                  >
                    <div className="flex items-center gap-3 overflow-hidden">
                      <div className="w-10 h-10 rounded-2xl bg-slate-800 border border-slate-700/60 flex items-center justify-center font-bold text-sm text-slate-200 flex-none relative">
                        {getInitials(user)}
                        <span
                          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-slate-900 ${
                            isOnline ? "bg-emerald-500" : "bg-slate-500"
                          }`}
                        />
                      </div>
                      <div className="truncate">
                        <h4 className="font-semibold text-sm text-white truncate">
                          {displayName(user)}
                        </h4>
                        <p className="text-[11px] text-slate-400 truncate">
                          {userHandle(user)}
                        </p>
                        {user.email && (
                          <p className="text-[11px] text-slate-400 flex items-center gap-1 truncate">
                            <Mail className="w-3 h-3 flex-none" />
                            <span className="truncate">{user.email}</span>
                          </p>
                        )}
                        {user.mobileNumber && (
                          <p className="text-[11px] text-slate-400 flex items-center gap-1 truncate">
                            <Smartphone className="w-3 h-3 flex-none" />
                            <span className="truncate">
                              {user.mobileNumber}
                            </span>
                          </p>
                        )}
                        <p className="text-[11px] text-slate-400">
                          {user.isFriend
                            ? "Friend"
                            : user.pendingReqStatus === "received"
                              ? "Wants to be friends"
                              : user.pendingReqStatus === "sent"
                                ? "Request pending"
                                : user.canChat
                                  ? "Accepts messages from non-friends"
                                  : "Send a friend request to chat"}
                        </p>
                      </div>
                    </div>

                    {user.isFriend ? (
                      <button
                        onClick={() => onSelectPeer(user)}
                        className="py-1.5 px-3 bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs rounded-xl flex items-center gap-1 cursor-pointer transition-colors flex-none"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Chat</span>
                      </button>
                    ) : user.pendingReqStatus === "received" ? (
                      <button
                        onClick={() =>
                          handleRespondRequest(
                            user.requestId,
                            "accept",
                            user.id,
                          )
                        }
                        className="py-1.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs rounded-xl flex items-center gap-1 cursor-pointer transition-colors flex-none"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Accept</span>
                      </button>
                    ) : user.pendingReqStatus === "sent" ? (
                      <div className="flex items-center gap-1 flex-none">
                        <span className="py-1.5 px-2.5 bg-slate-800 text-slate-400 text-xs font-medium rounded-xl flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> Pending
                        </span>
                        <button
                          onClick={() =>
                            handleCancelRequest(user.requestId, user.id)
                          }
                          className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-red-400 rounded-xl cursor-pointer transition-colors"
                          title="Cancel friend request"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : user.canChat ? (
                      <div className="flex items-center gap-1.5 flex-none">
                        <button
                          onClick={() => onSelectPeer(user)}
                          className="py-1.5 px-3 bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs rounded-xl flex items-center gap-1 cursor-pointer transition-colors"
                          title="Message"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Chat</span>
                        </button>
                        <button
                          onClick={() => handleSendFriendRequest(user.id)}
                          className="p-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl cursor-pointer transition-colors"
                          title="Add Friend"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => handleSendFriendRequest(user.id)}
                        className="py-1.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs rounded-xl flex items-center gap-1 cursor-pointer transition-colors flex-none"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Add Friend</span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === "requests" && (
          <div className="space-y-4 p-1">
            <div>
              <h4 className="text-xs font-bold uppercase text-slate-400 tracking-wider mb-2 px-1">
                Incoming Requests ({requests.incoming.length})
              </h4>
              {requests.incoming.length === 0 ? (
                <p className="text-xs text-slate-500 px-1 italic">
                  No incoming requests.
                </p>
              ) : (
                requests.incoming.map((req) => (
                  <div
                    key={req.id}
                    className="p-3 bg-slate-800/60 border border-slate-700/50 rounded-2xl flex items-center justify-between mb-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-white truncate">
                        {req.senderName || req.senderUsername}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate">
                        @{req.senderUsername}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          handleRespondRequest(req.id, "accept", req.senderId)
                        }
                        className="p-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl cursor-pointer"
                        title="Accept"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() =>
                          handleRespondRequest(req.id, "reject", req.senderId)
                        }
                        className="p-2 bg-slate-700 hover:bg-slate-600 text-slate-300 rounded-xl cursor-pointer"
                        title="Reject"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase text-slate-400 tracking-wider mb-2 px-1">
                Sent Requests ({requests.outgoing.length})
              </h4>
              {requests.outgoing.length === 0 ? (
                <p className="text-xs text-slate-500 px-1 italic">
                  No pending sent requests.
                </p>
              ) : (
                requests.outgoing.map((req) => (
                  <div
                    key={req.id}
                    className="p-3 bg-slate-800/30 border border-slate-800 rounded-2xl flex items-center justify-between mb-2"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-300 truncate">
                        {req.receiverName || req.receiverUsername}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        @{req.receiverUsername}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> Pending
                      </span>
                      <button
                        onClick={() =>
                          handleCancelRequest(req.id, req.receiverId)
                        }
                        className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-red-400 rounded-lg cursor-pointer transition-colors"
                        title="Cancel friend request"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
