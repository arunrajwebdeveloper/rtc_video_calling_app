import express from "express";
import http from "http";
import { randomBytes } from "crypto";
import { fileURLToPath } from "url";
import { Server } from "socket.io";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { User, Friend, FriendRequest, Message, CallLog } from "./models.js";
import {
  hashPassword,
  comparePassword,
  generateTokens,
  verifyRefreshToken,
  verifyAccessToken,
  authMiddleware,
} from "./auth.js";

// Load server/.env regardless of the working directory the process was
// started from. Real environment variables (e.g. Render dashboard settings)
// take precedence because dotenv does not override existing values.
dotenv.config({
  path: fileURLToPath(new URL("./.env", import.meta.url)),
});

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5656;

// Accept the common environment variable names used by hosting providers.
// Local development falls back to a local MongoDB instance; deployed
// environments must provide the URI through their environment settings.
const configuredMongoUri =
  process.env.MONGODB_URI ||
  process.env.MONGO_URI ||
  process.env.MONGODB_URL ||
  process.env.MONGO_URL ||
  process.env.DATABASE_URL ||
  "";
const MONGODB_URI =
  configuredMongoUri || "mongodb://127.0.0.1:27017/secure_rtc_chat_app";

function isValidId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeMobile(value) {
  if (value === undefined || value === null) return "";
  return String(value).replace(/\D/g, "");
}

function isValidMobile(normalized) {
  return /^\d{7,15}$/.test(normalized);
}

async function isMobileTaken(mobileNumber, exceptUserId = null) {
  const query = { mobileNumber };
  if (exceptUserId) query._id = { $ne: exceptUserId };
  return !!(await User.exists(query));
}

function normalizeEmail(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function isEmailTaken(email, exceptUserId = null) {
  const query = { email };
  if (exceptUserId) query._id = { $ne: exceptUserId };
  return !!(await User.exists(query));
}

const USERNAME_CHANGE_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

function normalizeUsername(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim().toLowerCase();
}

function isValidUsername(username) {
  return /^[a-z0-9][a-z0-9_.-]{1,22}[a-z0-9]$/.test(username);
}

function normalizeName(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim().replace(/\s+/g, " ");
}

function isValidName(name) {
  return name.length >= 2 && name.length <= 60;
}

function displayNameOf(user) {
  if (!user) return "";
  return user.name || user.username || "";
}

// Builds a unique handle from the user's real name, e.g. "Johnson Jose" ->
// "johnson-jose" (with a numeric suffix if that handle is already taken).
async function generateUsernameFromName(name) {
  const slug = String(name)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20)
    .replace(/-+$/g, "");

  const base =
    slug.length >= 3 ? slug : `user-${randomBytes(2).toString("hex")}`;

  if (!(await User.exists({ username: base }))) {
    return base;
  }
  for (let i = 2; i < 100; i += 1) {
    const candidate = `${base}-${i}`;
    if (
      candidate.length <= 24 &&
      !(await User.exists({ username: candidate }))
    ) {
      return candidate;
    }
  }
  return `user-${randomBytes(4).toString("hex")}`;
}

function formatUser(user) {
  return {
    id: user._id,
    name: displayNameOf(user),
    username: user.username,
    email: user.email || null,
    mobileNumber: user.mobileNumber || null,
    allowStrangerConnect: !!user.allowStrangerConnect,
    publicKey: user.publicKey || null,
    usernameLastChangedAt: user.usernameLastChangedAt || null,
  };
}

async function hasConversation(userA, userB) {
  return !!(await Message.exists({
    $or: [
      { senderId: userA, receiverId: userB },
      { senderId: userB, receiverId: userA },
    ],
  }));
}

// Whether `senderId` may currently send a message to `receiverId`.
// - Friends can always message each other.
// - A user who accepts messages from non-friends can receive them.
// - A user who accepts messages from non-friends can also reply in a
//   conversation that already exists (so chatting works both ways).
async function canSendMessage(senderId, receiverId) {
  if (await areFriends(senderId, receiverId)) return true;

  const [sender, receiver] = await Promise.all([
    User.findById(senderId).select("allowStrangerConnect"),
    User.findById(receiverId).select("allowStrangerConnect"),
  ]);
  if (!receiver) return false;
  if (receiver.allowStrangerConnect) return true;
  if (
    sender?.allowStrangerConnect &&
    (await hasConversation(senderId, receiverId))
  ) {
    return true;
  }
  return false;
}

async function areFriends(userA, userB) {
  return !!(await Friend.exists({
    $or: [
      { user1Id: userA, user2Id: userB },
      { user1Id: userB, user2Id: userA },
    ],
  }));
}

// Keep the signalling server alive through transient network / database
// outages. Individual socket handlers report their own errors.
process.on("unhandledRejection", (reason) => {
  console.error(
    "Unhandled promise rejection (server kept running):",
    reason?.message || reason,
  );
});
process.on("uncaughtException", (err) => {
  console.error("Uncaught exception (server kept running):", err);
});

mongoose.connection.on("disconnected", () => {
  console.warn("MongoDB disconnected. Waiting for automatic reconnect...");
});
mongoose.connection.on("reconnected", () => {
  console.log("MongoDB reconnected.");
});
mongoose.connection.on("error", (err) => {
  console.error("MongoDB error:", err.message);
});

// Connect to MongoDB
async function startServer() {
  if (!configuredMongoUri) {
    console.warn(
      "MONGODB_URI is not set. Falling back to local MongoDB at 127.0.0.1:27017. " +
        "When deploying (e.g. Render), add MONGODB_URI to the service's Environment Variables."
    );
  }
  try {
    await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
    console.log("Connected to MongoDB successfully");
  } catch (err) {
    console.error("MongoDB connection error:", err.message);
    console.error("Retrying in 5 seconds...");
    setTimeout(startServer, 5000);
    return;
  }

  server.listen(PORT, () => {
    console.log(`🚀 Chat & Video Signaling Server running on port ${PORT}`);
  });
}

// --- REST API ENDPOINTS ---

// Register
app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, password, publicKey, mobileNumber, email } = req.body;
    if (!password) {
      return res.status(400).json({ error: "Password is required." });
    }

    const cleanName = normalizeName(name);
    if (!isValidName(cleanName)) {
      return res
        .status(400)
        .json({ error: "Enter your full name (2-60 characters)." });
    }

    let cleanMobile = null;
    if (
      mobileNumber !== undefined &&
      mobileNumber !== null &&
      String(mobileNumber).trim() !== ""
    ) {
      const normalized = normalizeMobile(mobileNumber);
      if (!isValidMobile(normalized)) {
        return res
          .status(400)
          .json({ error: "Enter a valid mobile number (7-15 digits)." });
      }
      if (await isMobileTaken(normalized)) {
        return res
          .status(400)
          .json({ error: "This mobile number is already registered." });
      }
      cleanMobile = normalized;
    }

    let cleanEmail = null;
    if (email !== undefined && email !== null && String(email).trim() !== "") {
      const normalized = normalizeEmail(email);
      if (!isValidEmail(normalized)) {
        return res.status(400).json({ error: "Enter a valid email address." });
      }
      if (await isEmailTaken(normalized)) {
        return res
          .status(400)
          .json({ error: "This email address is already registered." });
      }
      cleanEmail = normalized;
    }

    // Usernames are generated from the user's name at signup and can be
    // changed later from Settings (once every 30 days).
    const username = await generateUsernameFromName(cleanName);
    const passwordHash = await hashPassword(password);
    const user = await User.create({
      name: cleanName,
      username,
      passwordHash,
      publicKey: publicKey || null,
      mobileNumber: cleanMobile,
      email: cleanEmail,
      allowStrangerConnect: false,
    });

    const { accessToken, refreshToken } = generateTokens(user);
    user.refreshToken = refreshToken;
    await user.save();

    res.json({
      accessToken,
      refreshToken,
      user: formatUser(user),
    });
  } catch (err) {
    console.error("Registration error:", err);
    res
      .status(500)
      .json({ error: "Internal server error during registration." });
  }
});

// Login (accepts username, email, or mobile number as the identifier)
app.post("/api/auth/login", async (req, res) => {
  try {
    const { identifier, username, password, publicKey } = req.body;
    const rawIdentifier = (identifier ?? username ?? "").trim();
    if (!rawIdentifier || !password) {
      return res.status(400).json({
        error: "Username/email/mobile number and password are required.",
      });
    }

    const cleanIdentifier = rawIdentifier.replace(/^@/, "");
    const conditions = [{ username: cleanIdentifier.toLowerCase() }];
    if (cleanIdentifier.includes("@")) {
      conditions.push({ email: normalizeEmail(cleanIdentifier) });
    }
    if (/^[+\d\s().-]+$/.test(cleanIdentifier)) {
      const digits = normalizeMobile(cleanIdentifier);
      if (digits.length >= 7) {
        conditions.push({ mobileNumber: digits });
      }
    }

    const user = await User.findOne({ $or: conditions });
    if (!user) {
      return res
        .status(400)
        .json({ error: "Invalid login details or password." });
    }

    const valid = await comparePassword(password, user.passwordHash);
    if (!valid) {
      return res
        .status(400)
        .json({ error: "Invalid login details or password." });
    }

    if (
      publicKey &&
      JSON.stringify(publicKey) !== JSON.stringify(user.publicKey)
    ) {
      user.publicKey = publicKey;
    }

    const { accessToken, refreshToken } = generateTokens(user);
    user.refreshToken = refreshToken;
    await user.save();

    res.json({
      accessToken,
      refreshToken,
      user: formatUser(user),
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Internal server error during login." });
  }
});

// Refresh Token Rotation
app.post("/api/auth/refresh", async (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    return res.status(401).json({ error: "Refresh token required" });
  }

  const decoded = verifyRefreshToken(refreshToken);
  if (!decoded) {
    return res.status(403).json({ error: "Invalid or expired refresh token" });
  }

  const user = await User.findById(decoded.id);
  if (!user || user.refreshToken !== refreshToken) {
    return res.status(403).json({ error: "Refresh token mismatch or revoked" });
  }

  // Issue new token pair (rotation)
  const tokens = generateTokens(user);
  user.refreshToken = tokens.refreshToken;
  await user.save();

  res.json({
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    user: formatUser(user),
  });
});

// Get Current User Profile
app.get("/api/auth/me", authMiddleware, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }
  res.json({ user: formatUser(user) });
});

// Update Settings
app.put("/api/user/settings", authMiddleware, async (req, res) => {
  try {
    const {
      name,
      allowStrangerConnect,
      publicKey,
      mobileNumber,
      email,
      username,
    } = req.body;
    const current = await User.findById(req.user.id);
    if (!current) {
      return res.status(404).json({ error: "User not found." });
    }

    const updates = {};
    if (name !== undefined) {
      const cleanName = normalizeName(name);
      if (!isValidName(cleanName)) {
        return res
          .status(400)
          .json({ error: "Enter your full name (2-60 characters)." });
      }
      updates.name = cleanName;
    }
    if (typeof allowStrangerConnect === "boolean") {
      updates.allowStrangerConnect = allowStrangerConnect;
    }
    if (publicKey !== undefined) {
      updates.publicKey = publicKey;
    }
    if (mobileNumber !== undefined) {
      if (mobileNumber === null || String(mobileNumber).trim() === "") {
        updates.mobileNumber = null;
      } else {
        const normalized = normalizeMobile(mobileNumber);
        if (!isValidMobile(normalized)) {
          return res
            .status(400)
            .json({ error: "Enter a valid mobile number (7-15 digits)." });
        }
        if (await isMobileTaken(normalized, req.user.id)) {
          return res
            .status(400)
            .json({ error: "This mobile number is already registered." });
        }
        updates.mobileNumber = normalized;
      }
    }
    if (email !== undefined) {
      if (email === null || String(email).trim() === "") {
        updates.email = null;
      } else {
        const normalized = normalizeEmail(email);
        if (!isValidEmail(normalized)) {
          return res
            .status(400)
            .json({ error: "Enter a valid email address." });
        }
        if (await isEmailTaken(normalized, req.user.id)) {
          return res
            .status(400)
            .json({ error: "This email address is already registered." });
        }
        updates.email = normalized;
      }
    }

    let usernameChanged = false;
    if (username !== undefined) {
      const cleanUsername = normalizeUsername(username);
      if (!cleanUsername) {
        return res.status(400).json({ error: "Username cannot be empty." });
      }
      if (!isValidUsername(cleanUsername)) {
        return res.status(400).json({
          error:
            "Username must be 3-24 characters and can only contain letters, numbers, hyphens, underscores and dots.",
        });
      }

      if (cleanUsername !== current.username) {
        if (current.usernameLastChangedAt) {
          const nextChange = new Date(
            current.usernameLastChangedAt.getTime() +
              USERNAME_CHANGE_COOLDOWN_MS,
          );
          if (Date.now() < nextChange.getTime()) {
            const nextStr = nextChange.toLocaleDateString("en-US", {
              year: "numeric",
              month: "short",
              day: "numeric",
            });
            return res.status(429).json({
              error: `You can change your username once every 30 days. Try again on ${nextStr}.`,
              nextUsernameChangeAt: nextChange.toISOString(),
            });
          }
        }

        const taken = await User.exists({
          username: cleanUsername,
          _id: { $ne: req.user.id },
        });
        if (taken) {
          return res.status(400).json({ error: "Username is already taken." });
        }

        updates.username = cleanUsername;
        updates.usernameLastChangedAt = new Date();
        usernameChanged = true;
      }
    }

    const updated = await User.findByIdAndUpdate(req.user.id, updates, {
      new: true,
    });
    if (!updated) {
      return res.status(404).json({ error: "User not found." });
    }

    let newTokens = null;
    if (usernameChanged) {
      newTokens = generateTokens(updated);
      updated.refreshToken = newTokens.refreshToken;
      await updated.save();
    }

    res.json({
      user: formatUser(updated),
      ...(newTokens
        ? {
            accessToken: newTokens.accessToken,
            refreshToken: newTokens.refreshToken,
          }
        : {}),
    });
  } catch (err) {
    console.error("Settings update error:", err);
    res.status(500).json({ error: "Failed to update settings." });
  }
});

// Search Users
app.get("/api/users/search", authMiddleware, async (req, res) => {
  const rawQuery = (req.query.q || "").trim();
  if (!rawQuery) {
    return res.json({ users: [] });
  }

  const query = rawQuery.replace(/^@/, "");
  const usernameRegex = new RegExp(escapeRegex(query), "i");
  const nameRegex = new RegExp(escapeRegex(query), "i");
  const emailRegex = new RegExp(escapeRegex(rawQuery), "i");
  const conditions = [
    { username: usernameRegex },
    { name: nameRegex },
    { email: emailRegex },
  ];

  // Allow searching by mobile number (with or without country code, spaces,
  // dashes, etc.). Only runs when the query looks like a phone number.
  if (/^[+\d\s().-]+$/.test(rawQuery)) {
    const digits = normalizeMobile(rawQuery);
    if (digits.length >= 3) {
      conditions.push({
        mobileNumber: new RegExp(escapeRegex(digits), "i"),
      });
      // If the searcher included a country code (e.g. +91), also try the last
      // 10 digits since stored numbers may not include the country code.
      if (digits.length > 10) {
        const last10 = digits.slice(-10);
        if (last10 !== digits) {
          conditions.push({
            mobileNumber: new RegExp(escapeRegex(last10), "i"),
          });
        }
      }
    }
  }

  const [users, me] = await Promise.all([
    User.find({
      _id: { $ne: req.user.id },
      $or: conditions,
    })
      .select("name username publicKey mobileNumber email allowStrangerConnect")
      .limit(20),
    User.findById(req.user.id).select("allowStrangerConnect"),
  ]);

  const formatted = await Promise.all(
    users.map(async (u) => {
      const isFriend = await areFriends(req.user.id, u._id);

      const pendingReq = await FriendRequest.findOne({
        $or: [
          { senderId: req.user.id, receiverId: u._id, status: "pending" },
          { senderId: u._id, receiverId: req.user.id, status: "pending" },
        ],
      });

      const isOnline = onlineUsers.has(u._id.toString());
      const canChat =
        isFriend ||
        !!u.allowStrangerConnect ||
        (!!me?.allowStrangerConnect &&
          (await hasConversation(req.user.id, u._id)));

      return {
        id: u._id,
        name: displayNameOf(u),
        username: u.username,
        email: u.email || null,
        mobileNumber: u.mobileNumber || null,
        allowStrangerConnect: !!u.allowStrangerConnect,
        publicKey: u.publicKey,
        isFriend,
        canChat,
        requestId: pendingReq ? pendingReq._id : null,
        pendingReqStatus: pendingReq
          ? pendingReq.senderId.toString() === req.user.id.toString()
            ? "sent"
            : "received"
          : null,
        isOnline,
      };
    }),
  );

  res.json({ users: formatted });
});

// Get Friends List (plus non-friend contacts with an allowed conversation)
app.get("/api/friends/list", authMiddleware, async (req, res) => {
  const [relations, me] = await Promise.all([
    Friend.find({
      $or: [{ user1Id: req.user.id }, { user2Id: req.user.id }],
    }),
    User.findById(req.user.id).select("allowStrangerConnect"),
  ]);

  const friendIds = relations.map((f) =>
    f.user1Id.toString() === req.user.id ? f.user2Id : f.user1Id,
  );
  const friendIdSet = new Set(friendIds.map((id) => id.toString()));

  const friends = await User.find({ _id: { $in: friendIds } }).select(
    "name username email mobileNumber allowStrangerConnect publicKey",
  );

  // Non-friend contacts that have messaged with the current user and are still
  // allowed to chat (either side accepts non-friend messages).
  const recentMessages = await Message.find({
    $or: [{ senderId: req.user.id }, { receiverId: req.user.id }],
  })
    .sort({ timestamp: -1 })
    .limit(500)
    .select("senderId receiverId");

  const nonFriendIds = new Set();
  for (const msg of recentMessages) {
    const other =
      msg.senderId.toString() === req.user.id
        ? msg.receiverId.toString()
        : msg.senderId.toString();
    if (!friendIdSet.has(other)) nonFriendIds.add(other);
  }

  let nonFriends = [];
  if (nonFriendIds.size > 0) {
    const users = await User.find({ _id: { $in: [...nonFriendIds] } }).select(
      "name username email mobileNumber allowStrangerConnect publicKey",
    );
    nonFriends = users.filter(
      (u) => me?.allowStrangerConnect || u.allowStrangerConnect,
    );
  }

  const toList = (u, isFriend) => ({
    id: u._id,
    name: displayNameOf(u),
    username: u.username,
    email: u.email || null,
    mobileNumber: u.mobileNumber || null,
    allowStrangerConnect: !!u.allowStrangerConnect,
    publicKey: u.publicKey,
    isOnline: onlineUsers.has(u._id.toString()),
    isFriend,
  });

  res.json({
    friends: [
      ...friends.map((f) => toList(f, true)),
      ...nonFriends.map((u) => toList(u, false)),
    ],
  });
});

// Get Pending Friend Requests
app.get("/api/friends/requests", authMiddleware, async (req, res) => {
  const incomingReqs = await FriendRequest.find({
    receiverId: req.user.id,
    status: "pending",
  }).populate("senderId", "name username");

  const outgoingReqs = await FriendRequest.find({
    senderId: req.user.id,
    status: "pending",
  }).populate("receiverId", "name username");

  const incoming = incomingReqs.map((r) => ({
    id: r._id,
    senderId: r.senderId._id,
    senderName: displayNameOf(r.senderId),
    senderUsername: r.senderId.username,
    createdAt: r.createdAt,
  }));

  const outgoing = outgoingReqs.map((r) => ({
    id: r._id,
    receiverId: r.receiverId._id,
    receiverName: displayNameOf(r.receiverId),
    receiverUsername: r.receiverId.username,
    createdAt: r.createdAt,
  }));

  res.json({ incoming, outgoing });
});

// Send Friend Request
app.post("/api/friends/request", authMiddleware, async (req, res) => {
  const { targetUserId } = req.body;
  if (!targetUserId || !isValidId(targetUserId)) {
    return res.status(400).json({ error: "Invalid target user." });
  }
  if (targetUserId.toString() === req.user.id.toString()) {
    return res.status(400).json({ error: "You cannot add yourself." });
  }

  const [targetUser, sender] = await Promise.all([
    User.findById(targetUserId),
    User.findById(req.user.id).select("name username"),
  ]);
  if (!targetUser) {
    return res.status(404).json({ error: "Target user not found." });
  }
  if (!sender) {
    return res.status(404).json({ error: "Your account was not found." });
  }

  if (await areFriends(req.user.id, targetUserId)) {
    return res.status(400).json({ error: "You are already friends." });
  }

  // If they already sent you a pending request, treat this as an accept.
  const incomingReq = await FriendRequest.findOne({
    senderId: targetUserId,
    receiverId: req.user.id,
    status: "pending",
  });

  if (incomingReq) {
    incomingReq.status = "accepted";
    await incomingReq.save();
    await Friend.create({ user1Id: req.user.id, user2Id: targetUserId });

    emitToUser(targetUserId.toString(), "friend-added", {
      requestId: incomingReq._id.toString(),
      peerId: sender._id,
      peerName: displayNameOf(sender),
      peerUsername: sender.username,
    });
    emitToUser(req.user.id, "friend-added", {
      requestId: incomingReq._id.toString(),
      peerId: targetUser._id.toString(),
      peerName: displayNameOf(targetUser),
      peerUsername: targetUser.username,
    });

    return res.json({
      message: "Friend request accepted. You are now friends.",
      autoAccepted: true,
      friend: {
        id: targetUser._id,
        name: displayNameOf(targetUser),
        username: targetUser.username,
        publicKey: targetUser.publicKey,
      },
    });
  }

  const existingOutgoing = await FriendRequest.findOne({
    senderId: req.user.id,
    receiverId: targetUserId,
    status: "pending",
  });
  if (existingOutgoing) {
    return res.json({
      message: "Friend request already sent.",
      request: existingOutgoing,
    });
  }

  const reqObj = await FriendRequest.create({
    senderId: req.user.id,
    receiverId: targetUserId,
    status: "pending",
  });

  emitToUser(targetUserId.toString(), "friend-request-received", {
    id: reqObj._id.toString(),
    senderId: sender._id,
    senderName: displayNameOf(sender),
    senderUsername: sender.username,
    createdAt: reqObj.createdAt,
  });

  res.json({
    message: "Friend request sent successfully.",
    request: reqObj,
  });
});

// Respond to Friend Request
app.post("/api/friends/respond", authMiddleware, async (req, res) => {
  const { requestId, action } = req.body;
  if (
    !requestId ||
    !isValidId(requestId) ||
    !["accept", "reject"].includes(action)
  ) {
    return res.status(400).json({ error: "Invalid request or action." });
  }

  const friendReq = await FriendRequest.findOne({
    _id: requestId,
    receiverId: req.user.id,
    status: "pending",
  });

  if (!friendReq) {
    return res.status(404).json({ error: "Friend request not found." });
  }

  const senderId = friendReq.senderId.toString();
  const receiverId = friendReq.receiverId.toString();

  if (action === "accept") {
    friendReq.status = "accepted";
    await friendReq.save();

    if (!(await areFriends(senderId, receiverId))) {
      await Friend.create({
        user1Id: friendReq.senderId,
        user2Id: friendReq.receiverId,
      });
    }

    const [sender, receiver] = await Promise.all([
      User.findById(senderId),
      User.findById(receiverId),
    ]);

    emitToUser(senderId, "friend-added", {
      requestId: friendReq._id.toString(),
      peerId: receiverId,
      peerName: displayNameOf(receiver),
      peerUsername: receiver ? receiver.username : "",
    });
    emitToUser(receiverId, "friend-added", {
      requestId: friendReq._id.toString(),
      peerId: senderId,
      peerName: displayNameOf(sender),
      peerUsername: sender ? sender.username : "",
    });
  } else {
    friendReq.status = "rejected";
    await friendReq.save();
  }

  emitToUser(senderId, "friend-request-response", {
    requestId: friendReq._id.toString(),
    responderId: req.user.id,
    action,
  });

  res.json({ message: `Friend request ${action}ed successfully.` });
});

// Cancel an outgoing Friend Request
app.delete(
  "/api/friends/request/:requestId",
  authMiddleware,
  async (req, res) => {
    const { requestId } = req.params;
    if (!isValidId(requestId)) {
      return res.status(400).json({ error: "Invalid request id." });
    }

    const friendReq = await FriendRequest.findOne({
      _id: requestId,
      senderId: req.user.id,
      status: "pending",
    });

    if (!friendReq) {
      return res
        .status(404)
        .json({ error: "Pending friend request not found." });
    }

    await friendReq.deleteOne();

    emitToUser(friendReq.receiverId.toString(), "friend-request-cancelled", {
      requestId: friendReq._id.toString(),
      senderId: req.user.id,
    });

    res.json({ message: "Friend request cancelled." });
  },
);

// Remove a Friend
app.delete("/api/friends/:friendId", authMiddleware, async (req, res) => {
  const { friendId } = req.params;
  if (!isValidId(friendId)) {
    return res.status(400).json({ error: "Invalid friend id." });
  }

  const relation = await Friend.findOne({
    $or: [
      { user1Id: req.user.id, user2Id: friendId },
      { user1Id: friendId, user2Id: req.user.id },
    ],
  });

  if (!relation) {
    return res
      .status(404)
      .json({ error: "You are not friends with this user." });
  }

  await relation.deleteOne();

  // Clear old request records so a fresh request can be sent later.
  await FriendRequest.deleteMany({
    $or: [
      { senderId: req.user.id, receiverId: friendId },
      { senderId: friendId, receiverId: req.user.id },
    ],
  });

  emitToUser(req.user.id, "friend-removed", { friendId: friendId.toString() });
  emitToUser(friendId, "friend-removed", { friendId: req.user.id });

  res.json({ message: "Friend removed successfully." });
});

// Get Chat Messages History with Peer (friends only)
app.get("/api/messages/:peerId", authMiddleware, async (req, res) => {
  const { peerId } = req.params;
  if (!isValidId(peerId)) {
    return res.status(400).json({ error: "Invalid user id." });
  }

  const peer = await User.findById(peerId);
  if (!peer) {
    return res.status(404).json({ error: "User not found." });
  }

  const [friends, me] = await Promise.all([
    areFriends(req.user.id, peerId),
    User.findById(req.user.id).select("allowStrangerConnect"),
  ]);
  if (!friends && !me?.allowStrangerConnect && !peer.allowStrangerConnect) {
    return res.status(403).json({
      error: "You must be friends to view this conversation.",
    });
  }

  const messages = await Message.find({
    $or: [
      { senderId: req.user.id, receiverId: peerId },
      { senderId: peerId, receiverId: req.user.id },
    ],
  })
    .sort({ timestamp: -1 })
    .limit(100);

  const callLogs = await CallLog.find({
    $or: [
      { callerId: req.user.id, receiverId: peerId },
      { callerId: peerId, receiverId: req.user.id },
    ],
  })
    .sort({ startedAt: -1 })
    .limit(100);

  res.json({
    messages: messages.reverse(),
    callLogs: callLogs.reverse(),
    peerPublicKey: peer.publicKey,
  });
});

// --- REAL-TIME SOCKET SERVER ---

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

const onlineUsers = new Map(); // userId -> Set(socketId)
const callPeers = new Map(); // userId -> peer userId for active/ringing calls
const callSessions = new Map(); // pairKey -> active/ringing call details

function callPairKey(a, b) {
  const x = a.toString();
  const y = b.toString();
  return x < y ? `${x}:${y}` : `${y}:${x}`;
}

function startCallSession(callerId, receiverId, isVideo) {
  const session = {
    callerId: callerId.toString(),
    receiverId: receiverId.toString(),
    isVideo: !!isVideo,
    startedAt: new Date(),
    acceptedAt: null,
  };
  callSessions.set(callPairKey(callerId, receiverId), session);
  linkCall(callerId, receiverId);
  return session;
}

function finishCallSession(userId, peerId) {
  const key = callPairKey(userId, peerId);
  const session = callSessions.get(key) || null;
  if (session) callSessions.delete(key);
  unlinkCall(userId, peerId);
  return session;
}

async function recordCallLog(session, status) {
  if (!session) return null;
  try {
    const duration =
      status === "completed" && session.acceptedAt
        ? Math.max(
            0,
            Math.round((Date.now() - session.acceptedAt.getTime()) / 1000),
          )
        : 0;

    const log = await CallLog.create({
      callerId: session.callerId,
      receiverId: session.receiverId,
      isVideo: session.isVideo,
      status,
      duration,
      startedAt: session.startedAt,
    });

    const payload = log.toObject();
    emitToUser(session.callerId, "call-log", payload);
    emitToUser(session.receiverId, "call-log", payload);
    return payload;
  } catch (err) {
    console.error("Failed to save call log:", err.message);
    return null;
  }
}

function linkCall(userId, peerId) {
  if (!userId || !peerId) return;
  callPeers.set(userId.toString(), peerId.toString());
  callPeers.set(peerId.toString(), userId.toString());
}

function unlinkCall(userId, peerId) {
  const uid = userId ? userId.toString() : null;
  const pid = peerId ? peerId.toString() : null;

  // Only break the link that actually matches, so ending one call cannot
  // clear an unrelated active call.
  if (uid && (!pid || callPeers.get(uid) === pid)) callPeers.delete(uid);
  if (pid && (!uid || callPeers.get(pid) === uid)) callPeers.delete(pid);
}

function emitToUser(userId, event, payload) {
  if (!userId) return;
  const sockets = onlineUsers.get(userId.toString());
  if (sockets) {
    for (const socketId of sockets) {
      io.to(socketId).emit(event, payload);
    }
  }
}

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) {
    return next(new Error("Authentication token required"));
  }
  const decoded = verifyAccessToken(token);
  if (!decoded) {
    return next(new Error("Invalid or expired authentication token"));
  }
  socket.userId = decoded.id;
  socket.username = decoded.username;
  next();
});

io.on("connection", (socket) => {
  const userId = socket.userId;
  console.log(
    `User connected: ${socket.username} (${userId}) [Socket: ${socket.id}]`,
  );

  if (!onlineUsers.has(userId)) {
    onlineUsers.set(userId, new Set());
  }
  onlineUsers.get(userId).add(socket.id);

  socket.broadcast.emit("user-status", { userId, isOnline: true });

  // Send initial online list to connected user
  const onlineList = Array.from(onlineUsers.keys());
  socket.emit("online-users-list", onlineList);

  // Real-time Chat Messaging (friends only)
  socket.on(
    "send-message",
    async ({ receiverId, ciphertext, iv, isE2ee, clientId }) => {
      try {
        if (!receiverId || !isValidId(receiverId) || !ciphertext || !iv) {
          socket.emit("message-error", { clientId, error: "Invalid message." });
          return;
        }

        const receiver = await User.findById(receiverId).select(
          "allowStrangerConnect",
        );
        if (!receiver) {
          socket.emit("message-error", {
            clientId,
            error: "This user no longer exists.",
          });
          return;
        }

        const allowed = await canSendMessage(userId, receiverId);
        if (!allowed) {
          socket.emit("message-error", {
            clientId,
            error: "This user only accepts messages from friends.",
          });
          return;
        }

        const savedMsg = await Message.create({
          senderId: userId,
          receiverId,
          ciphertext,
          iv,
          isE2ee: isE2ee ?? true,
        });

        const payload = { ...savedMsg.toObject(), clientId };
        emitToUser(receiverId, "receive-message", payload);
        socket.emit("message-sent", payload);
      } catch (err) {
        console.error("send-message error:", err);
        socket.emit("message-error", {
          clientId,
          error: "Failed to send message.",
        });
      }
    },
  );

  // Typing Indicators (subject to messaging permission)
  socket.on("typing", async ({ receiverId, isTyping }) => {
    try {
      if (!receiverId || !isValidId(receiverId)) return;
      if (!(await canSendMessage(userId, receiverId))) return;
      emitToUser(receiverId, "user-typing", { senderId: userId, isTyping });
    } catch (err) {
      console.error("typing error:", err.message);
    }
  });

  // --- WEBRTC CALL SIGNALING ---
  socket.on("call-user", async ({ targetUserId, offer, isVideo }) => {
    try {
      if (!targetUserId || !isValidId(targetUserId) || !offer) {
        socket.emit("call-error", { error: "Invalid call request." });
        return;
      }
      if (targetUserId.toString() === userId) {
        socket.emit("call-error", { error: "You cannot call yourself." });
        return;
      }

      const targetUser = await User.findById(targetUserId);
      if (!targetUser) {
        socket.emit("call-error", { error: "This user no longer exists." });
        return;
      }

      if (!(await areFriends(userId, targetUserId))) {
        socket.emit("call-error", {
          error: "You must be friends before you can start a call.",
        });
        return;
      }

      if (!onlineUsers.has(targetUserId.toString())) {
        socket.emit("call-error", {
          error: `${displayNameOf(targetUser)} is offline right now.`,
        });
        return;
      }

      if (callPeers.has(userId)) {
        socket.emit("call-error", {
          error: "You are already in a call. End it before starting another.",
        });
        return;
      }

      if (callPeers.has(targetUserId.toString())) {
        socket.emit("call-error", {
          error: `${displayNameOf(targetUser)} is already on another call.`,
        });
        return;
      }

      const caller = await User.findById(userId).select("name username");
      const callerInfo = {
        id: userId,
        name: displayNameOf(caller) || socket.username,
        username: caller?.username || socket.username,
        socketId: socket.id,
      };

      startCallSession(userId, targetUserId, isVideo);
      emitToUser(targetUserId, "incoming-call", {
        caller: callerInfo,
        offer,
        isVideo,
      });
    } catch (err) {
      console.error("call-user error:", err.message);
      socket.emit("call-error", {
        error: "Could not start the call right now. Please try again.",
      });
    }
  });

  socket.on("answer-call", ({ targetUserId, answer }) => {
    if (!targetUserId || !isValidId(targetUserId) || !answer) return;
    const session = callSessions.get(callPairKey(userId, targetUserId));
    if (
      session &&
      session.receiverId === userId.toString() &&
      session.callerId === targetUserId.toString() &&
      !session.acceptedAt
    ) {
      session.acceptedAt = new Date();
    }
    emitToUser(targetUserId, "call-answered", {
      answer,
      responderId: userId,
      responderSocketId: socket.id,
    });
  });

  socket.on("reject-call", async ({ targetUserId }) => {
    if (!targetUserId || !isValidId(targetUserId)) return;
    try {
      const session = finishCallSession(userId, targetUserId);
      if (session) {
        await recordCallLog(
          session,
          session.acceptedAt ? "completed" : "declined",
        );
      }
      emitToUser(targetUserId, "call-rejected", { responderId: userId });
    } catch (err) {
      console.error("reject-call error:", err.message);
    }
  });

  socket.on("cancel-call", async ({ targetUserId, reason }) => {
    if (!targetUserId || !isValidId(targetUserId)) return;
    try {
      const session = finishCallSession(userId, targetUserId);
      if (session) {
        const status = session.acceptedAt
          ? "completed"
          : reason === "no-answer"
            ? "no-answer"
            : "cancelled";
        await recordCallLog(session, status);
      }
      emitToUser(targetUserId, "call-cancelled", { callerId: userId });
    } catch (err) {
      console.error("cancel-call error:", err.message);
    }
  });

  socket.on("end-call", async ({ targetUserId }) => {
    if (!targetUserId || !isValidId(targetUserId)) return;
    try {
      const session = finishCallSession(userId, targetUserId);
      if (session) {
        const status = session.acceptedAt
          ? "completed"
          : userId.toString() === session.callerId
            ? "cancelled"
            : "declined";
        await recordCallLog(session, status);
      }
      emitToUser(targetUserId, "call-ended", { peerId: userId });
    } catch (err) {
      console.error("end-call error:", err.message);
    }
  });

  socket.on("ice-candidate", ({ targetUserId, candidate }) => {
    if (!targetUserId || !isValidId(targetUserId) || !candidate) return;
    emitToUser(targetUserId, "ice-candidate", { candidate, senderId: userId });
  });

  socket.on("media-toggle", ({ targetUserId, type, muted }) => {
    if (!targetUserId || !isValidId(targetUserId)) return;
    emitToUser(targetUserId, "media-toggle", { type, muted, senderId: userId });
  });

  socket.on("disconnect", async () => {
    console.log(`User disconnected: ${socket.username} (${userId})`);
    const userSockets = onlineUsers.get(userId);
    if (userSockets) {
      userSockets.delete(socket.id);
      if (userSockets.size === 0) {
        onlineUsers.delete(userId);
        socket.broadcast.emit("user-status", { userId, isOnline: false });

        // End any ringing/active call this user was part of.
        const peerId = callPeers.get(userId);
        if (peerId) {
          const session = finishCallSession(userId, peerId);
          if (session) {
            await recordCallLog(
              session,
              session.acceptedAt ? "completed" : "missed",
            );
          }
          emitToUser(peerId, "call-ended", {
            peerId: userId,
            reason: "disconnected",
          });
        }
      }
    }
  });
});

startServer();
