import mongoose from "mongoose";

const UserSchema = new mongoose.Schema({
  name: { type: String, default: null, trim: true },
  username: { type: String, required: true, unique: true, trim: true, lowercase: true },
  passwordHash: { type: String, required: true },
  allowStrangerConnect: { type: Boolean, default: false },
  publicKey: { type: Object, default: null },
  mobileNumber: { type: String, default: null, index: true },
  email: { type: String, default: null, index: true },
  usernameLastChangedAt: { type: Date, default: null },
  refreshToken: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
});

const FriendSchema = new mongoose.Schema({
  user1Id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  user2Id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  createdAt: { type: Date, default: Date.now },
});

const FriendRequestSchema = new mongoose.Schema({
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  receiverId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  status: { type: String, enum: ["pending", "accepted", "rejected"], default: "pending" },
  createdAt: { type: Date, default: Date.now },
});

const MessageSchema = new mongoose.Schema({
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  receiverId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  ciphertext: { type: String, required: true },
  iv: { type: String, required: true },
  isE2ee: { type: Boolean, default: true },
  timestamp: { type: Date, default: Date.now },
});

const CallLogSchema = new mongoose.Schema({
  callerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  receiverId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  isVideo: { type: Boolean, default: false },
  status: {
    type: String,
    enum: ["completed", "missed", "declined", "cancelled", "no-answer", "failed"],
    default: "missed",
  },
  duration: { type: Number, default: 0 }, // talk time in seconds
  startedAt: { type: Date, default: Date.now, index: true },
});

export const User = mongoose.model("User", UserSchema);
export const Friend = mongoose.model("Friend", FriendSchema);
export const FriendRequest = mongoose.model("FriendRequest", FriendRequestSchema);
export const Message = mongoose.model("Message", MessageSchema);
export const CallLog = mongoose.model("CallLog", CallLogSchema);
