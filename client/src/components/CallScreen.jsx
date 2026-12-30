import React, { useState, useEffect, useRef } from "react";
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Shield,
  Loader2,
  Clock,
} from "lucide-react";
import { toast } from "react-toastify";
import { cn } from "../lib/utils";
import { soundManager } from "../lib/sound.js";
import { formatClock, displayName, userHandle } from "../lib/format.js";

const configuration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
  ],
};

const CALL_TIMEOUT_MS = 40000;

function describeMediaError(err) {
  if (!navigator.mediaDevices?.getUserMedia) {
    return "Calling needs a secure connection. Open the app over HTTPS or localhost.";
  }

  switch (err?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Microphone/camera permission was denied. Allow access in the browser address bar and try again.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "No microphone or camera was found on this device.";
    case "NotReadableError":
    case "TrackStartError":
      return "Your camera or microphone is being used by another app or browser. Close the other call/app and try again.";
    case "OverconstrainedError":
      return "Your camera does not support the requested video settings.";
    case "AbortError":
      return "The camera/microphone could not be started. Please try again.";
    default:
      return `Could not access your microphone or camera${
        err?.message ? ` (${err.message})` : ""
      }.`;
  }
}

const AUDIO_CONSTRAINTS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

const VIDEO_CONSTRAINTS = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
  facingMode: "user",
};

export default function CallScreen({ callState, socket, onEndCall }) {
  const isIncoming = callState.type === "incoming";
  const isVideoCall = callState.isVideo;
  const remoteUserId = callState.peer?.id;
  const peerName = displayName(callState.peer) || "Partner";
  const peerHandle = userHandle(callState.peer);

  const [callAccepted, setCallAccepted] = useState(false);
  const [isCalling, setIsCalling] = useState(callState.type === "outgoing");
  const [mediaReady, setMediaReady] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [camMuted, setCamMuted] = useState(!isVideoCall);
  const [cameraUnavailable, setCameraUnavailable] = useState(false);
  const [remoteMicMuted, setRemoteMicMuted] = useState(false);
  const [remoteCamMuted, setRemoteCamMuted] = useState(false);
  const [connectionState, setConnectionState] = useState("new");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const socketRef = useRef(socket);
  const userVideo = useRef(null);
  const partnerVideo = useRef(null);
  const peerConnection = useRef(null);
  const localStream = useRef(null);
  const iceCandidateQueue = useRef([]);
  const callTimeoutRef = useRef(null);

  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  // Ring until the call is answered (works for both incoming and outgoing).
  useEffect(() => {
    if (!callAccepted) {
      soundManager.startCallRingtone();
    } else {
      soundManager.stopCallRingtone();
    }
    return () => soundManager.stopCallRingtone();
  }, [callAccepted]);

  // Call duration timer (starts once the call is connected).
  useEffect(() => {
    if (!callAccepted) {
      setElapsedSeconds(0);
      return;
    }

    const startedAt = Date.now();
    setElapsedSeconds(0);
    const timer = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);

    return () => clearInterval(timer);
  }, [callAccepted]);

  // If the camera could not be started, let the peer know this is voice-only.
  useEffect(() => {
    if (!callAccepted || !cameraUnavailable) return;
    socketRef.current?.emit("media-toggle", {
      targetUserId: remoteUserId,
      type: "video",
      muted: true,
    });
  }, [callAccepted, cameraUnavailable, remoteUserId]);

  // Acquire local media and, for outgoing calls, create/send the offer.
  useEffect(() => {
    let cancelled = false;
    let acquiredStream = null;
    let offerSent = false;

    async function acquireLocalMedia() {
      if (!isVideoCall) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: AUDIO_CONSTRAINTS,
          video: false,
        });
        return { stream, cameraUnavailable: false };
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: AUDIO_CONSTRAINTS,
          video: VIDEO_CONSTRAINTS,
        });
        return { stream, cameraUnavailable: false };
      } catch (videoErr) {
        // The camera is often locked by another app/browser (very common when
        // testing two windows on one laptop). Fall back to a voice-only call
        // instead of ending the whole call.
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: AUDIO_CONSTRAINTS,
            video: false,
          });
          return { stream, cameraUnavailable: true, videoErr };
        } catch (audioErr) {
          audioErr.videoError = videoErr;
          throw audioErr;
        }
      }
    }

    async function setupMediaAndCall() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Media devices are not supported in this browser.");
        }

        const media = await acquireLocalMedia();
        acquiredStream = media.stream;

        // StrictMode runs effects twice in development. Ignore the first run
        // instead of creating duplicate calls / offers.
        if (cancelled) {
          acquiredStream.getTracks().forEach((track) => track.stop());
          return;
        }

        localStream.current = acquiredStream;
        if (userVideo.current) {
          userVideo.current.srcObject = acquiredStream;
        }
        setMediaReady(true);

        if (media.cameraUnavailable) {
          setCameraUnavailable(true);
          setCamMuted(true);
          toast.warn(
            "Camera could not be started (it may be in use by another browser or app). Continuing with voice only.",
          );
        }

        if (callState.type === "outgoing") {
          const pc = createPeerConnection(remoteUserId);
          const offer = await pc.createOffer();
          if (cancelled) {
            pc.close();
            if (peerConnection.current === pc) peerConnection.current = null;
            return;
          }

          await pc.setLocalDescription(offer);
          if (cancelled) {
            pc.close();
            if (peerConnection.current === pc) peerConnection.current = null;
            return;
          }

          socketRef.current?.emit("call-user", {
            targetUserId: remoteUserId,
            offer,
            isVideo: isVideoCall,
          });
          offerSent = true;

          callTimeoutRef.current = setTimeout(() => {
            if (cancelled) return;
            toast.info(`${peerName} is not answering.`);
            endCallLocally({
              notifyPeer: true,
              event: "cancel-call",
              reason: "no-answer",
            });
          }, CALL_TIMEOUT_MS);
        }
      } catch (err) {
        if (cancelled) return;
        console.error("Error accessing media devices for call:", err);

        toast.error(describeMediaError(err), { autoClose: 6000 });

        const shouldNotifyPeer = isIncoming || offerSent;
        endCallLocally({
          notifyPeer: shouldNotifyPeer,
          event: isIncoming ? "reject-call" : "cancel-call",
        });
      }
    }

    setupMediaAndCall();

    return () => {
      cancelled = true;
      if (acquiredStream && acquiredStream !== localStream.current) {
        acquiredStream.getTracks().forEach((track) => track.stop());
      }
      cleanupWebRTC();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Socket signaling handlers.
  useEffect(() => {
    if (!socket) return;

    const handleCallAnswered = async ({ answer }) => {
      clearCallTimeout();
      soundManager.stopCallRingtone();

      try {
        const pc = peerConnection.current;
        if (!pc) throw new Error("No peer connection available.");
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        await processQueuedIceCandidates();
        setCallAccepted(true);
        setIsCalling(false);
        toast.success(`Connected with ${peerName}`);
      } catch (err) {
        console.error("Failed to apply call answer:", err);
        toast.error("Could not establish the call.");
        endCallLocally({ notifyPeer: true, event: "end-call" });
      }
    };

    const handleCallRejected = () => {
      clearCallTimeout();
      soundManager.stopCallRingtone();
      toast.info(`${peerName} declined the call.`);
      endCallLocally({ notifyPeer: false });
    };

    const handleCallCancelled = () => {
      clearCallTimeout();
      soundManager.stopCallRingtone();
      toast.info(`${peerName} cancelled the call.`);
      endCallLocally({ notifyPeer: false });
    };

    const handleCallEnded = () => {
      clearCallTimeout();
      soundManager.stopCallRingtone();
      toast.info(`Call with ${peerName} ended.`);
      endCallLocally({ notifyPeer: false });
    };

    const handleIceCandidate = async ({ candidate }) => {
      if (!candidate) return;
      const pc = peerConnection.current;

      if (pc && pc.remoteDescription?.type) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.error("Error adding received ICE candidate:", err);
        }
      } else {
        iceCandidateQueue.current.push(candidate);
      }
    };

    const handleMediaToggle = ({ type, muted }) => {
      if (type === "video") setRemoteCamMuted(muted);
      if (type === "audio") setRemoteMicMuted(muted);
    };

    socket.on("call-answered", handleCallAnswered);
    socket.on("call-rejected", handleCallRejected);
    socket.on("call-cancelled", handleCallCancelled);
    socket.on("call-ended", handleCallEnded);
    socket.on("ice-candidate", handleIceCandidate);
    socket.on("media-toggle", handleMediaToggle);

    return () => {
      socket.off("call-answered", handleCallAnswered);
      socket.off("call-rejected", handleCallRejected);
      socket.off("call-cancelled", handleCallCancelled);
      socket.off("call-ended", handleCallEnded);
      socket.off("ice-candidate", handleIceCandidate);
      socket.off("media-toggle", handleMediaToggle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket]);

  function clearCallTimeout() {
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
      callTimeoutRef.current = null;
    }
  }

  function createPeerConnection(targetUserId) {
    const pc = new RTCPeerConnection(configuration);
    peerConnection.current = pc;

    if (localStream.current) {
      localStream.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStream.current);
      });
    }

    // Outgoing video call where our own camera failed: still ask to receive
    // the peer's video instead of downgrading the entire session.
    if (
      callState.type === "outgoing" &&
      isVideoCall &&
      !localStream.current?.getVideoTracks().length
    ) {
      pc.addTransceiver("video", { direction: "recvonly" });
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socketRef.current?.emit("ice-candidate", {
          targetUserId,
          candidate: event.candidate,
        });
      }
    };

    pc.ontrack = (event) => {
      if (partnerVideo.current) {
        partnerVideo.current.srcObject = event.streams[0];
        partnerVideo.current.play?.().catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      setConnectionState(state);
      if (state === "failed") {
        toast.error("Call connection failed.");
        endCallLocally({ notifyPeer: true, event: "end-call" });
      }
    };

    return pc;
  }

  async function processQueuedIceCandidates() {
    const pc = peerConnection.current;
    if (!pc) return;

    while (iceCandidateQueue.current.length > 0) {
      const candidate = iceCandidateQueue.current.shift();
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.error("Error adding queued ICE candidate:", err);
      }
    }
  }

  function cleanupWebRTC() {
    clearCallTimeout();

    if (localStream.current) {
      localStream.current.getTracks().forEach((track) => track.stop());
      localStream.current = null;
    }
    if (peerConnection.current) {
      peerConnection.current.onicecandidate = null;
      peerConnection.current.ontrack = null;
      peerConnection.current.onconnectionstatechange = null;
      peerConnection.current.close();
      peerConnection.current = null;
    }
    iceCandidateQueue.current = [];
  }

  function endCallLocally({
    notifyPeer = false,
    event = "end-call",
    reason = undefined,
  } = {}) {
    clearCallTimeout();
    soundManager.stopCallRingtone();

    if (notifyPeer && remoteUserId && socketRef.current) {
      socketRef.current.emit(event, {
        targetUserId: remoteUserId,
        ...(reason ? { reason } : {}),
      });
    }

    cleanupWebRTC();
    onEndCall();
  }

  async function acceptCall() {
    if (accepting || callAccepted) return;

    if (!mediaReady || !localStream.current) {
      toast.info("Your microphone is still starting. Please try again.");
      return;
    }

    setAccepting(true);
    try {
      soundManager.stopCallRingtone();
      if (!callState.offer) throw new Error("Call offer is missing.");

      const pc = createPeerConnection(remoteUserId);
      await pc.setRemoteDescription(new RTCSessionDescription(callState.offer));
      await processQueuedIceCandidates();

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      socketRef.current?.emit("answer-call", {
        targetUserId: remoteUserId,
        answer,
      });

      setCallAccepted(true);
      setIsCalling(false);
      toast.success(`Connected with ${peerName}`);
    } catch (err) {
      console.error("Failed to accept call:", err);
      toast.error("Could not answer the call. Please try again.");
      endCallLocally({ notifyPeer: true, event: "reject-call" });
    } finally {
      setAccepting(false);
    }
  }

  function rejectCall() {
    endCallLocally({ notifyPeer: true, event: "reject-call" });
  }

  function cancelCall() {
    endCallLocally({ notifyPeer: true, event: "cancel-call" });
  }

  function terminateCall() {
    endCallLocally({ notifyPeer: true, event: "end-call" });
  }

  function toggleMic() {
    const audioTrack = localStream.current?.getAudioTracks()[0];
    if (!audioTrack) {
      toast.error("No microphone is available.");
      return;
    }

    audioTrack.enabled = !audioTrack.enabled;
    const muted = !audioTrack.enabled;
    setMicMuted(muted);
    socketRef.current?.emit("media-toggle", {
      targetUserId: remoteUserId,
      type: "audio",
      muted,
    });
  }

  function toggleCam() {
    if (!isVideoCall || cameraUnavailable) return;

    const videoTrack = localStream.current?.getVideoTracks()[0];
    if (!videoTrack) {
      toast.error("No camera is available.");
      return;
    }

    videoTrack.enabled = !videoTrack.enabled;
    const muted = !videoTrack.enabled;
    setCamMuted(muted);
    socketRef.current?.emit("media-toggle", {
      targetUserId: remoteUserId,
      type: "video",
      muted,
    });
  }

  const statusLabel = callAccepted
    ? `Connected with ${peerName}`
    : isCalling
      ? `Calling ${peerName}...`
      : isIncoming
        ? `Incoming call from ${peerName}`
        : `Call with ${peerName}`;

  return (
    <div className="w-dvw h-dvh flex bg-slate-950 select-none lg:p-2 items-center justify-center">
      <div className="h-full w-full lg:h-[90dvh] lg:w-fit lg:aspect-14/9 group m-auto bg-slate-900 shadow-2xl lg:rounded-2xl overflow-hidden relative border border-slate-800">
        <div className="absolute top-4 left-4 right-4 z-20 flex items-center justify-between gap-2 pointer-events-none">
          <div className="bg-slate-900/80 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-800 flex items-center gap-2 min-w-0">
            <span
              className={cn(
                "w-2.5 h-2.5 rounded-full flex-none",
                callAccepted ? "bg-emerald-500" : "bg-amber-400 animate-pulse",
              )}
            />
            <span className="text-xs font-semibold text-white truncate">
              {statusLabel}
            </span>
            {callAccepted && (
              <span className="text-xs font-mono font-bold text-emerald-300 tabular-nums flex items-center gap-1 flex-none">
                <Clock className="w-3 h-3" />
                {formatClock(elapsedSeconds)}
              </span>
            )}
            {callAccepted && connectionState === "connected" && (
              <span className="text-[10px] uppercase tracking-wide text-emerald-400 font-bold flex-none">
                live
              </span>
            )}
          </div>

          <div className="bg-emerald-500/10 backdrop-blur-md px-2.5 py-1.5 rounded-xl border border-emerald-500/20 text-emerald-400 text-xs font-medium flex items-center gap-1.5 flex-none">
            <Shield className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Secure Call</span>
          </div>
        </div>

        <div className="absolute z-30 bottom-4 sm:bottom-6 left-1/2 transform -translate-x-1/2 w-[calc(100%-1.5rem)] sm:w-auto flex justify-center">
          {isCalling && !callAccepted && (
            <button
              type="button"
              onClick={cancelCall}
              className="bg-red-600 hover:bg-red-500 text-white font-semibold px-6 h-14 rounded-full shadow-lg shadow-red-600/30 flex items-center gap-2 cursor-pointer transition-all"
            >
              <PhoneOff className="w-5 h-5" /> Cancel Call
            </button>
          )}

          {isIncoming && !callAccepted && (
            <div className="flex items-center gap-3 bg-slate-900/95 backdrop-blur-md p-3 rounded-2xl border border-slate-700 shadow-2xl w-full sm:w-auto justify-center">
              <button
                type="button"
                onClick={acceptCall}
                disabled={accepting || !mediaReady}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-5 sm:px-6 h-14 rounded-xl shadow-lg shadow-emerald-600/30 flex items-center gap-2 cursor-pointer transition-all disabled:opacity-60 disabled:cursor-not-allowed flex-1 sm:flex-none justify-center"
              >
                {accepting || !mediaReady ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Phone className="w-5 h-5" />
                )}
                {accepting
                  ? "Connecting..."
                  : mediaReady
                    ? "Accept"
                    : "Starting mic..."}
              </button>
              <button
                type="button"
                onClick={rejectCall}
                className="bg-red-600 hover:bg-red-500 text-white font-semibold px-5 sm:px-6 h-14 rounded-xl shadow-lg shadow-red-600/30 flex items-center gap-2 cursor-pointer transition-all flex-1 sm:flex-none justify-center"
              >
                <PhoneOff className="w-5 h-5" /> Reject
              </button>
            </div>
          )}

          {callAccepted && (
            <div className="flex items-center gap-3 bg-slate-900/95 backdrop-blur-md p-3 rounded-2xl border border-slate-700 shadow-2xl">
              <button
                type="button"
                onClick={toggleMic}
                title={micMuted ? "Unmute microphone" : "Mute microphone"}
                className={cn(
                  "w-14 h-14 rounded-xl flex items-center justify-center cursor-pointer transition-all shadow-md",
                  micMuted
                    ? "bg-red-500/20 text-red-300 border border-red-500/40"
                    : "bg-slate-800 hover:bg-slate-700 text-white",
                )}
              >
                {micMuted ? (
                  <MicOff className="w-6 h-6" />
                ) : (
                  <Mic className="w-6 h-6" />
                )}
              </button>

              {isVideoCall && (
                <button
                  type="button"
                  onClick={toggleCam}
                  disabled={cameraUnavailable}
                  title={
                    cameraUnavailable
                      ? "Camera unavailable (in use by another app or browser)"
                      : camMuted
                        ? "Turn camera on"
                        : "Turn camera off"
                  }
                  className={cn(
                    "w-14 h-14 rounded-xl flex items-center justify-center transition-all shadow-md",
                    cameraUnavailable
                      ? "bg-slate-800/60 text-slate-500 cursor-not-allowed"
                      : "cursor-pointer",
                    !cameraUnavailable && camMuted
                      ? "bg-red-500/20 text-red-300 border border-red-500/40"
                      : !cameraUnavailable &&
                          "bg-slate-800 hover:bg-slate-700 text-white",
                  )}
                >
                  {camMuted ? (
                    <VideoOff className="w-6 h-6" />
                  ) : (
                    <Video className="w-6 h-6" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={terminateCall}
                title="End call"
                className="w-14 h-14 bg-red-600 hover:bg-red-500 text-white rounded-xl flex items-center justify-center shadow-lg shadow-red-600/30 cursor-pointer transition-all"
              >
                <PhoneOff className="w-6 h-6" />
              </button>
            </div>
          )}
        </div>

        {isVideoCall && (
          <div className="h-36 sm:h-44 group-hover:h-40 sm:group-hover:h-52 aspect-9/14 rounded-2xl overflow-hidden absolute top-16 right-4 z-10 transition-all duration-200 border border-slate-700/60 shadow-xl bg-slate-950">
            <p className="absolute bottom-2 left-2 text-white text-xs font-medium z-10 flex items-center gap-1.5 bg-black/50 px-2 py-0.5 rounded-md backdrop-blur-xs">
              <span>You</span>
              {micMuted && <MicOff className="w-3.5 h-3.5 text-red-400" />}
            </p>
            <div className="absolute inset-0 flex items-center justify-center z-5 pointer-events-none">
              {camMuted && <VideoOff className="w-8 h-8 text-slate-400" />}
            </div>
            <video
              ref={userVideo}
              autoPlay
              muted
              playsInline
              className={cn(
                "w-full h-full bg-slate-950 object-contain",
                camMuted && "opacity-0",
              )}
            />
          </div>
        )}

        <div className="absolute inset-0 w-full h-full bg-slate-950 flex items-center justify-center">
          {!callAccepted && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 font-medium z-5 gap-3 bg-slate-950/85 backdrop-blur-sm px-6 text-center">
              <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white text-2xl font-bold shadow-lg shadow-blue-500/20">
                {peerName.substring(0, 2).toUpperCase()}
              </div>
              <p className="text-sm">
                {isCalling
                  ? `Calling ${peerName}...`
                  : isIncoming
                    ? `Incoming ${isVideoCall ? "video" : "voice"} call from ${peerName}`
                    : `Call with ${peerName}`}
              </p>
              {peerHandle && (
                <p className="text-xs text-slate-400 -mt-2">{peerHandle}</p>
              )}
              <p className="text-xs text-slate-500">
                {mediaReady
                  ? "Your microphone is ready."
                  : "Preparing your microphone..."}
              </p>
            </div>
          )}

          {callAccepted && remoteMicMuted && (
            <div className="absolute top-20 left-1/2 -translate-x-1/2 z-10 text-xs bg-black/65 text-amber-200 px-3 py-1 rounded-lg backdrop-blur-xs flex items-center gap-1.5">
              <MicOff className="w-3.5 h-3.5" /> {peerName} muted their
              microphone
            </div>
          )}

          {callAccepted && remoteCamMuted && isVideoCall && (
            <div className="absolute inset-0 flex items-center justify-center z-5 bg-black/50 backdrop-blur-xs pointer-events-none">
              <div className="text-sm font-medium text-slate-200 bg-black/60 px-4 py-2 rounded-xl flex items-center gap-2">
                <VideoOff className="w-5 h-5 text-red-300" />
                {peerName} turned their camera off
              </div>
            </div>
          )}

          <video
            ref={partnerVideo}
            autoPlay
            playsInline
            className={cn(
              "object-contain",
              isVideoCall
                ? "w-full h-full"
                : "absolute w-px h-px opacity-0 pointer-events-none",
            )}
          />

          {!isVideoCall && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-24 h-24 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white text-3xl font-bold shadow-2xl shadow-blue-500/20">
                {peerName.substring(0, 2).toUpperCase()}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
