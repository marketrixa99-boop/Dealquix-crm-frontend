import { Grid3X3, Headphones, Loader2, Mic, MicOff, Phone, PhoneOff, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { SessionDelegate, Web } from "sip.js";
import { dialixaApi, dialixaError } from "@/services/dialixaApi";
import { useCallStore } from "@/store/call.store";
import { dialerKeys } from "../hooks/useCallHistory";
import { trackBrowserCall } from "../browserCallLog";
import { playBusyTone, startRingtone } from "../callSounds";
import { maskPhoneNumber } from "@/utils/maskPhoneNumber";

type PhoneState = "offline" | "connecting" | "ready" | "dialing" | "ringing" | "incoming" | "answering" | "connected";
const isOnCall = (state: PhoneState) => ["dialing", "ringing", "incoming", "answering", "connected"].includes(state);
// 9ance's documented STUN server. Stored SIP lines may come without one, and
// without a public address 9ance may have no way to send audio to the browser.
const DEFAULT_ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];
const RECONNECT_DELAYS_MS = [3000, 10000, 30000, 60000];
function rejectionMessage(code: number | undefined, reason: string | undefined) {
  const detail = `(SIP ${code ?? "unknown"}${reason ? ` ${reason}` : ""})`;
  if (code === 487) return "Call ended.";
  if (code === 486 || code === 600) return `The customer is busy. ${detail}`;
  if (code === 408 || code === 480) return `The customer did not answer or is unreachable. ${detail}`;
  if (code === 603) return `The customer declined the call. ${detail}`;
  if (code === 404 || code === 484) return `9ance could not route this number. ${detail}`;
  if (code === 401 || code === 403 || code === 407) return `9ance did not allow this line to call out. ${detail}`;
  return `9ance could not place the call. ${detail}`;
}
// SimpleUser keeps its SIP session private, but the caller, the reason a call was
// cancelled and in-band keypad tones are only available there.
interface SipSession {
  remoteIdentity?: { uri?: { user?: string } };
  delegate?: SessionDelegate;
  sessionDescriptionHandler?: { sendDtmf: (tones: string) => boolean };
}
const sipSession = (phone: Web.SimpleUser) => (phone as unknown as { session?: SipSession }).session;
const DTMF_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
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
  const setDialFromBrowser = useCallStore((s) => s.setDialFromBrowser);
  const aor = useRef("");
  const [callerNumber, setCallerNumber] = useState("");
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [sentKeys, setSentKeys] = useState("");
  const answeredElsewhere = useRef(false);
  const reconnectTimer = useRef<number | undefined>(undefined);
  const reconnectAttempt = useRef(0);
  const callLog = useRef<ReturnType<typeof trackBrowserCall> | null>(null);
  const onCall = isOnCall(state);
  const refreshHistory = () => void queryClient.invalidateQueries({ queryKey: dialerKeys.all });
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
      window.clearTimeout(reconnectTimer.current);
      reconnectAttempt.current = 0;
      callLog.current?.finish();
      callLog.current = null;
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
    callLog.current?.finish();
    callLog.current = null;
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

  // An offline line silently misses incoming calls, so restore it without a click.
  const scheduleReconnect = () => {
    window.clearTimeout(reconnectTimer.current);
    const delay = RECONNECT_DELAYS_MS[Math.min(reconnectAttempt.current++, RECONNECT_DELAYS_MS.length - 1)];
    reconnectTimer.current = window.setTimeout(() => void connectRef.current(), delay);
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
    window.clearTimeout(reconnectTimer.current);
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
      aor.current = settings.aor;
      if (!isCurrent() || !audio.current) return;
      const phone = new Web.SimpleUser(settings.websocket, {
        aor: settings.aor,
        userAgentOptions: {
          authorizationUsername: settings.username,
          authorizationPassword: settings.password,
          logBuiltinEnabled: false,
          logConfiguration: false,
          sessionDescriptionHandlerFactoryOptions: { peerConnectionConfiguration: { iceServers: settings.iceServers?.length ? settings.iceServers : DEFAULT_ICE_SERVERS } },
        },
        media: { constraints: { audio: true, video: false }, remote: { audio: audio.current } },
        delegate: {
          onRegistered: () => {
            if (!isCurrent()) return;
            const renewal = registered.current;
            registered.current = true;
            reconnectAttempt.current = 0;
            if (!renewal) void dialixaApi.agentReady().catch((error) => {
              console.warn("[Dealquix SIP] Agent was not marked ready.", dialixaError(error));
              if (isCurrent() && !isOnCall(stateRef.current)) setNotice("You can make calls, but 9ance may not send you incoming calls. Reload the page to try again.");
            });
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
            setNotice("Your audio line was unregistered. Reconnecting shortly, or select Connect audio.");
            scheduleReconnect();
          },
          onServerDisconnect: () => {
            if (!isCurrent()) return;
            disconnect();
            setNotice("The connection to 9ance was lost. Reconnecting shortly, or select Connect audio.");
            scheduleReconnect();
          },
          onCallReceived: () => {
            if (!isCurrent()) return;
            callRevision.current++;
            setNotice("");
            setMuted(false);
            setPlaybackBlocked(false);
            const session = sipSession(phone), caller = session?.remoteIdentity?.uri?.user ?? "";
            answeredElsewhere.current = false;
            if (session) session.delegate = { ...session.delegate, onCancel: ({ request }) => {
              answeredElsewhere.current = /cause\s*=\s*200\b|completed elsewhere/i.test(request.getHeader("Reason") ?? "");
            } };
            setCallerNumber(maskPhoneNumber(caller));
            callLog.current = trackBrowserCall({ direction: "inbound", number: caller.slice(0, 32) }, refreshHistory);
            transition("incoming");
          },
          onCallAnswered: () => {
            if (!isCurrent() || !isOnCall(stateRef.current)) return;
            transition("connected");
            callLog.current?.answered();
            setMuted(phone.isMuted());
            void playAudio();
          },
          onCallHangup: () => {
            if (!isCurrent()) return;
            callRevision.current++;
            const unanswered = stateRef.current === "incoming", declined = unanswered && endingRef.current;
            const takenByTeammate = unanswered && answeredElsewhere.current;
            setKeypadOpen(false);
            setSentKeys("");
            endingRef.current = false;
            window.clearTimeout(endTimer.current);
            setEnding(false);
            setMuted(false);
            setPlaybackBlocked(false);
            setNotice(takenByTeammate ? "Answered on another line." : unanswered && !declined ? "Missed incoming call." : "Call ended.");
            transition(registered.current ? "ready" : "offline");
            // Let the SIP rejection code or a failed start, which follow this, be recorded first.
            const endedCall = callLog.current;
            callLog.current = null;
            if (takenByTeammate) endedCall?.discard();
            else if (declined) endedCall?.finish(603);
            else window.setTimeout(() => endedCall?.finish(), 0);
          },
        },
      });
      client.current = phone;
      registrationTimer.current = window.setTimeout(() => {
        if (!isCurrent()) return;
        disconnect();
        setNotice("9ance did not confirm audio registration. Select Connect audio to try again.");
        if (reconnectAttempt.current) scheduleReconnect();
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
      if (reconnectAttempt.current && stage !== "permission") scheduleReconnect();
    }
  };

  const connectRef = useRef(connect);
  useEffect(() => { connectRef.current = connect; });

  // Go online after sign-in so incoming calls arrive with the dialer closed. This only
  // happens where microphone access was already allowed, and in one tab at a time.
  useEffect(() => {
    let cancelled = false, release: (() => void) | undefined;
    void (async () => {
      const permission = await navigator.permissions?.query({ name: "microphone" as PermissionName }).catch(() => null);
      if (cancelled || permission?.state !== "granted") return;
      if (!navigator.locks) { void connectRef.current(); return; }
      await navigator.locks.request(`dealquix-phone-${ownerId}`, () => {
        if (cancelled) return;
        void connectRef.current();
        return new Promise<void>((resolve) => { release = resolve; });
      });
    })();
    return () => { cancelled = true; release?.(); };
  }, [ownerId]);

  useEffect(() => state === "incoming" ? startRingtone() : undefined, [state]);

  useEffect(() => {
    if (!onDialerPage) { autoAttempted.current = false; return; }
    if (!autoAttempted.current) { autoAttempted.current = true; void connect(); }
    // Open once; retries are explicit so a failure never loops microphone prompts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onDialerPage, ownerId]);

  // The browser invites the customer directly over its registered SIP line.
  // 9ance's click-to-call API would call this same browser first instead.
  const dial = async (number: string, leadId?: string) => {
    const phone = client.current;
    if (!phone || stateRef.current !== "ready") return;
    const attempt = generation.current, call = ++callRevision.current;
    const isCurrentCall = () => attempt === generation.current && call === callRevision.current;
    transition("dialing");
    setNotice("");
    setMuted(false);
    setPlaybackBlocked(false);
    const log = callLog.current = trackBrowserCall({ number, ...(leadId && { leadId }) }, refreshHistory);
    try {
      await phone.call(aor.current.replace(/^(sips?:)[^@]*@/, `$1${number}@`), { earlyMedia: true }, {
        requestDelegate: {
          onProgress: () => { if (isCurrentCall() && stateRef.current === "dialing") transition("ringing"); },
          // SIP.js reports the hangup just before this, so only replace its notice.
          onReject: ({ message }) => {
            log.finish(message.statusCode);
            if ([486, 600, 603].includes(message.statusCode ?? 0)) playBusyTone();
            console.info("[Dealquix SIP] Outgoing call rejected.", { statusCode: message.statusCode, reason: message.reasonPhrase });
            if (attempt === generation.current && !isOnCall(stateRef.current)) setNotice(rejectionMessage(message.statusCode, message.reasonPhrase));
          },
        },
      });
    } catch (error) {
      log.finish(undefined, true);
      if (callLog.current === log) callLog.current = null;
      if (attempt !== generation.current) return;
      if (isCurrentCall()) transition("ready");
      if (!isOnCall(stateRef.current)) setNotice(`Could not start the call. ${error instanceof Error ? error.message : "Try again."}`);
    }
  };
  const dialRef = useRef(dial);
  useEffect(() => { dialRef.current = dial; });
  useEffect(() => {
    setDialFromBrowser((number, leadId) => void dialRef.current(number, leadId));
    return () => setDialFromBrowser(null);
  }, [setDialFromBrowser]);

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

  const sendKey = (key: string) => {
    const phone = client.current;
    if (!phone || stateRef.current !== "connected" || endingRef.current) return;
    setNotice("");
    setSentKeys((keys) => (keys + key).slice(-20));
    // Menus normally listen for in-band tones; SIP INFO is the fallback.
    if (sipSession(phone)?.sessionDescriptionHandler?.sendDtmf(key)) return;
    phone.sendDTMF(key).catch(() => setNotice("That key could not be sent. Try again."));
  };

  const control = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
  return <section aria-label="In-app audio" className={compact ? "border-b border-outline-variant/20 bg-surface px-5 py-3" : `space-y-3 rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-4 ${embedded || onDialerPage ? "" : onCall ? "fixed inset-x-4 bottom-24 z-[70] mx-auto max-w-md shadow-xl" : "hidden"}`}>
    <audio ref={audio} autoPlay aria-label="Remote call audio" />
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p role="status" className="flex items-center gap-2 text-xs font-medium text-on-surface-variant">{["connecting", "dialing", "ringing", "answering"].includes(state) ? <Loader2 size={15} className="motion-safe:animate-spin" /> : <Headphones size={15} className={onCall || state === "ready" ? "text-primary" : ""} />}{state === "offline" ? "Browser audio offline" : state === "connecting" ? "Connecting audio…" : state === "dialing" ? "Calling customer…" : state === "ringing" ? "Ringing customer…" : state === "incoming" ? `Incoming call${callerNumber && ` · ${callerNumber}`}` : state === "answering" ? "Answering call…" : state === "connected" ? "Audio connected" : "Browser audio ready"}</p>
      <div className="flex items-center gap-2">
        {state === "offline" && <button type="button" onClick={() => void connect()} className={`${control} bg-primary/8 text-primary hover:bg-primary/15`}>Connect audio</button>}
        {state === "incoming" && <button type="button" onClick={() => void answer()} className={`${control} bg-primary text-on-primary`}><Phone size={14} />Answer</button>}
        {state === "connected" && <button type="button" aria-pressed={muted} disabled={ending} onClick={toggleMute} className={`${control} border border-outline-variant/50 text-on-surface`}>{muted ? <MicOff size={14} /> : <Mic size={14} />}{muted ? "Unmute" : "Mute"}</button>}
        {state === "connected" && <button type="button" aria-expanded={keypadOpen} onClick={() => setKeypadOpen((open) => !open)} className={`${control} border border-outline-variant/50 text-on-surface`}><Grid3X3 size={14} />Keys</button>}
        {onCall && <button type="button" disabled={ending} onClick={() => void hangUp()} className={`${control} bg-error text-on-error`}><PhoneOff size={14} />{ending ? "Ending…" : state === "incoming" ? "Decline" : "End"}</button>}
      </div>
    </div>
    {state === "connected" && keypadOpen && <div aria-label="In-call keypad" role="group" className="mt-3">
      <p aria-label="Keys sent" className="mb-2 h-5 truncate text-center font-mono text-sm tracking-widest text-on-surface">{sentKeys}</p>
      <div className="mx-auto grid max-w-[240px] grid-cols-3 gap-2">{DTMF_KEYS.map((key) => <button key={key} type="button" disabled={ending} aria-label={`Send ${key}`} onClick={() => sendKey(key)} className="h-10 rounded-lg bg-surface-container-low text-lg font-medium text-on-surface hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50">{key}</button>)}</div>
    </div>}
    {playbackBlocked && onCall && <button type="button" onClick={() => void playAudio()} className={`${control} mt-2 bg-primary/8 text-primary`}><Volume2 size={14} />Play call audio</button>}
    {notice && <p role="alert" className="mt-2 text-xs leading-5 text-error">{notice}</p>}
  </section>;
}
