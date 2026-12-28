import { Headphones, Loader2, Mic, MicOff, Phone, PhoneOff, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Web } from "sip.js";
import { dialixaApi, dialixaError } from "@/services/dialixaApi";
import { useCallStore } from "@/store/call.store";
import { dialerKeys } from "../hooks/useCallHistory";

type PhoneState = "offline" | "connecting" | "ready" | "incoming" | "answering" | "connected";
const isOnCall = (state: PhoneState) => ["incoming", "answering", "connected"].includes(state);
function releasePhone(phone: Web.SimpleUser | null) {
  if (!phone) return;
  // Release microphone tracks immediately, even when the transport is already lost.
  phone.localMediaStream?.getTracks().forEach((track) => track.stop());
  void phone.disconnect().catch(() => {});
}

export function BrowserPhone({ ownerId, onDialerPage, embedded = false, compact = false }: { ownerId: string; onDialerPage: boolean; embedded?: boolean; compact?: boolean }) {
  const [state, setState] = useState<PhoneState>("offline");
  const [notice, setNotice] = useState("");
  const [muted, setMuted] = useState(false);
  const [ending, setEnding] = useState(false);
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const stateRef = useRef<PhoneState>("offline");
  const endingRef = useRef(false);
  const registered = useRef(false);
  const client = useRef<Web.SimpleUser | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const generation = useRef(0);
  const callRevision = useRef(0);
  const registrationTimer = useRef<number | undefined>(undefined);
  const endTimer = useRef<number | undefined>(undefined);
  const autoAttempted = useRef(false);
  const queryClient = useQueryClient();
  const setBrowserPhone = useCallStore((s) => s.setBrowserPhone);
  const setOutgoingCallPending = useCallStore((s) => s.setOutgoingCallPending);
  const onCall = isOnCall(state);
  const canAnswer = () => stateRef.current === "incoming" && !endingRef.current;

  const transition = (next: PhoneState) => {
    stateRef.current = next;
    setState(next);
    setBrowserPhone({ ownerId, ready: next === "ready" || isOnCall(next), busy: isOnCall(next) });
  };

  useEffect(() => {
    const element = audio.current;
    const connectionVersion = generation, sessionVersion = callRevision;
    setBrowserPhone({ ownerId, ready: false, busy: false });
    return () => {
      connectionVersion.current++;
      sessionVersion.current++;
      autoAttempted.current = false;
      stateRef.current = "offline";
      registered.current = false;
      endingRef.current = false;
      window.clearTimeout(registrationTimer.current);
      window.clearTimeout(endTimer.current);
      const phone = client.current;
      client.current = null;
      releasePhone(phone);
      if (element) { element.pause(); element.srcObject = null; }
      if (useCallStore.getState().browserPhone?.ownerId === ownerId) setBrowserPhone(null);
    };
  }, [ownerId, setBrowserPhone]);

  const disconnect = () => {
    generation.current++;
    callRevision.current++;
    registered.current = false;
    endingRef.current = false;
    window.clearTimeout(registrationTimer.current);
    window.clearTimeout(endTimer.current);
    const phone = client.current;
    client.current = null;
    setMuted(false);
    setEnding(false);
    setPlaybackBlocked(false);
    transition("offline");
    releasePhone(phone);
    if (audio.current) { audio.current.pause(); audio.current.srcObject = null; }
  };

  const playAudio = async () => {
    const attempt = generation.current, call = callRevision.current;
    try {
      await audio.current?.play();
      if (attempt === generation.current && call === callRevision.current) setPlaybackBlocked(false);
    } catch {
      if (attempt === generation.current && call === callRevision.current) setPlaybackBlocked(true);
    }
  };

  const connect = async () => {
    // A synchronous guard prevents multiple clients before React rerenders.
    if (stateRef.current !== "offline") return;
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      setNotice("In-app audio requires WebRTC and microphone access in this browser.");
      return;
    }
    const attempt = ++generation.current;
    const isCurrent = () => generation.current === attempt;
    transition("connecting");
    setNotice("");
    let stage: "permission" | "fetch_config" | "websocket" | "register" = "permission";
    try {
      const permissionStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      permissionStream.getTracks().forEach((track) => track.stop());
      if (!isCurrent()) return;
      stage = "fetch_config";
      const [{ Web }, settings] = await Promise.all([import("sip.js"), dialixaApi.browserPhone()]);
      stage = "websocket";
      if (!isCurrent() || !audio.current) return;
      const phone = new Web.SimpleUser(settings.websocket, {
        aor: settings.aor,
        userAgentOptions: {
          authorizationUsername: settings.username,
          authorizationPassword: settings.password,
          logBuiltinEnabled: false,
          logConfiguration: false,
          sessionDescriptionHandlerFactoryOptions: { peerConnectionConfiguration: { iceServers: settings.iceServers || [] } },
        },
        media: { constraints: { audio: true, video: false }, remote: { audio: audio.current } },
        delegate: {
          onRegistered: () => {
            if (!isCurrent()) return;
            registered.current = true;
            window.clearTimeout(registrationTimer.current);
            // Registration renewals must never erase an incoming or active call.
            if (!isOnCall(stateRef.current)) transition("ready");
            if (settings.source !== "provider") void dialixaApi.verifySipConfiguration().catch(() => {
              if (isCurrent()) setNotice("Audio is connected, but SIP verification could not be saved. Check your SIP settings after this call.");
            });
          },
          onUnregistered: () => {
            if (!isCurrent()) return;
            disconnect();
            setNotice("Your audio line was unregistered. Select Connect audio to reconnect.");
          },
          onServerDisconnect: () => {
            if (!isCurrent()) return;
            disconnect();
            setNotice("The connection to 9ance was lost. Select Connect audio to reconnect.");
          },
          onCallReceived: () => {
            if (!isCurrent()) return;
            callRevision.current++;
            const call = callRevision.current;
            setNotice("");
            setMuted(false);
            setPlaybackBlocked(false);
            if (useCallStore.getState().outgoingCallPending) {
              console.info("[Dealquix SIP] Auto-answering agent leg for CRM-initiated outgoing call.");
              transition("answering");
              void phone.answer().catch((error) => {
                if (!isCurrent() || call !== callRevision.current || stateRef.current !== "answering" || endingRef.current) return;
                setOutgoingCallPending(false);
                const detail = error instanceof Error ? error.message : String(error);
                console.error("[Dealquix SIP] Automatic outgoing-leg answer failed:", detail);
                transition("incoming");
                setNotice(`Automatic connection failed: ${detail}. You can answer manually.`);
              });
              return;
            }
            transition("incoming");
          },
          onCallAnswered: () => {
            if (!isCurrent() || !isOnCall(stateRef.current)) return;
            setOutgoingCallPending(false);
            transition("connected");
            setMuted(phone.isMuted());
            void playAudio();
          },
          onCallHangup: () => {
            if (!isCurrent()) return;
            callRevision.current++;
            endingRef.current = false;
            window.clearTimeout(endTimer.current);
            setEnding(false);
            setMuted(false);
            setOutgoingCallPending(false);
            setPlaybackBlocked(false);
            setNotice("Call ended.");
            transition(registered.current ? "ready" : "offline");
            void queryClient.invalidateQueries({ queryKey: dialerKeys.all });
            // Synchronize the final record even if the user is currently in chat.
            void queryClient.fetchQuery({ queryKey: [...dialerKeys.all, "current-call", ownerId], queryFn: dialixaApi.liveCall, staleTime: 0 }).catch(() => {});
          },
        },
      });
      client.current = phone;
      registrationTimer.current = window.setTimeout(() => {
        if (!isCurrent()) return;
        disconnect();
        setNotice("9ance did not confirm audio registration. Select Connect audio to try again.");
      }, 15000);
      await phone.connect();
      if (!isCurrent()) { releasePhone(phone); return; }
      stage = "register";
      await phone.register();
    } catch (error) {
      if (!isCurrent()) return;
      disconnect();
      const prefix = stage === "permission" ? "Allow microphone access to use in-app calling."
        : stage === "fetch_config" ? "Could not retrieve your assigned 9ance audio settings."
        : stage === "websocket" ? "Could not connect to the 9ance audio server."
        : "9ance did not complete audio registration.";
      setNotice(`${prefix} ${dialixaError(error)}`);
    }
  };

  useEffect(() => {
    if (!onDialerPage) { autoAttempted.current = false; return; }
    if (!autoAttempted.current) { autoAttempted.current = true; void connect(); }
    // Open once; retries are explicit so a failure never loops microphone prompts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onDialerPage, ownerId]);

  const answer = async () => {
    const phone = client.current;
    if (!phone || !canAnswer()) return;
    const attempt = generation.current, call = callRevision.current;
    transition("answering");
    setNotice("");
    try { await phone.answer(); }
    catch {
      if (attempt !== generation.current || call !== callRevision.current || stateRef.current !== "answering" || endingRef.current) return;
      transition("incoming");
      setNotice("Could not answer the call. Check microphone access and try again, or decline the call.");
    }
  };

  const hangUp = async () => {
    const phone = client.current;
    if (!phone || !isOnCall(stateRef.current) || endingRef.current) return;
    const attempt = generation.current, call = callRevision.current;
    endingRef.current = true;
    setEnding(true);
    setNotice("");
    // Keep the active state until SIP confirms termination; offer retry on failure.
    endTimer.current = window.setTimeout(() => {
      if (attempt !== generation.current || call !== callRevision.current) return;
      endingRef.current = false;
      setEnding(false);
      setNotice("Call ending is not confirmed yet. Check your connection and try End again.");
    }, 10000);
    try {
      if (stateRef.current === "incoming") await phone.decline();
      else await phone.hangup();
    } catch {
      if (attempt !== generation.current || call !== callRevision.current) return;
      window.clearTimeout(endTimer.current);
      endingRef.current = false;
      setEnding(false);
      setNotice("Could not end the call. Check your connection and try again.");
    }
  };

  const toggleMute = () => {
    const phone = client.current;
    if (!phone || stateRef.current !== "connected" || endingRef.current) return;
    try {
      const next = !phone.isMuted();
      if (next) phone.mute(); else phone.unmute();
      const actual = phone.isMuted();
      setMuted(actual);
      setNotice(actual === next ? "" : "Microphone change was not confirmed. Try again.");
    } catch { setNotice("Could not change microphone mute. Try again."); }
  };

  const control = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
  return <section aria-label="In-app audio" className={compact ? "border-b border-outline-variant/20 bg-surface px-5 py-3" : `space-y-3 rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-4 ${embedded || onDialerPage ? "" : onCall ? "fixed inset-x-4 bottom-24 z-[70] mx-auto max-w-md shadow-xl" : "hidden"}`}>
    <audio ref={audio} autoPlay aria-label="Remote call audio" />
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p role="status" className="flex items-center gap-2 text-xs font-medium text-on-surface-variant">{state === "connecting" || state === "answering" ? <Loader2 size={15} className="motion-safe:animate-spin" /> : <Headphones size={15} className={onCall || state === "ready" ? "text-primary" : ""} />}{state === "offline" ? "Browser audio offline" : state === "connecting" ? "Connecting audio…" : state === "incoming" ? "Incoming call" : state === "answering" ? "Answering call…" : state === "connected" ? "Audio connected" : "Browser audio ready"}</p>
      <div className="flex items-center gap-2">
        {state === "offline" && <button type="button" onClick={() => void connect()} className={`${control} bg-primary/8 text-primary hover:bg-primary/15`}>Connect audio</button>}
        {state === "incoming" && <button type="button" onClick={() => void answer()} className={`${control} bg-primary text-on-primary`}><Phone size={14} />Answer</button>}
        {state === "connected" && <button type="button" aria-pressed={muted} disabled={ending} onClick={toggleMute} className={`${control} border border-outline-variant/50 text-on-surface`}>{muted ? <MicOff size={14} /> : <Mic size={14} />}{muted ? "Unmute" : "Mute"}</button>}
        {onCall && <button type="button" disabled={ending} onClick={() => void hangUp()} className={`${control} bg-error text-on-error`}><PhoneOff size={14} />{ending ? "Ending…" : state === "incoming" ? "Decline" : "End"}</button>}
      </div>
    </div>
    {playbackBlocked && onCall && <button type="button" onClick={() => void playAudio()} className={`${control} mt-2 bg-primary/8 text-primary`}><Volume2 size={14} />Play call audio</button>}
    {notice && <p role="alert" className="mt-2 text-xs leading-5 text-error">{notice}</p>}
  </section>;
}
