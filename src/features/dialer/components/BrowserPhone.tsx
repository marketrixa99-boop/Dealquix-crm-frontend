import { useEffect, useRef, useState } from "react";
import type { Web } from "sip.js";
import { dialixaApi, dialixaError } from "@/services/dialixaApi";
import { useCallStore } from "@/store/call.store";

type PhoneState = "offline" | "connecting" | "ready" | "incoming" | "answering" | "connected";

export function BrowserPhone({ ownerId, onDialerPage }: { ownerId: string; onDialerPage: boolean }) {
  const [state, setState] = useState<PhoneState>("offline");
  const [notice, setNotice] = useState("");
  const [muted, setMuted] = useState(false);
  const client = useRef<Web.SimpleUser | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const generation = useRef(0);
  const registrationTimer = useRef<number | undefined>(undefined);

  const onCall = state === "incoming" || state === "answering" || state === "connected";
  const setBrowserPhone = useCallStore((s) => s.setBrowserPhone);

  useEffect(() => {
    setBrowserPhone({ ownerId, ready: state === "ready" || onCall, busy: onCall });
  }, [ownerId, state, onCall, setBrowserPhone]);

  useEffect(() => () => {
    generation.current++;
    window.clearTimeout(registrationTimer.current);
    const phone = client.current;
    client.current = null;
    if (phone) void phone.disconnect().catch(() => {});
    if (useCallStore.getState().browserPhone?.ownerId === ownerId) setBrowserPhone(null);
  }, [ownerId, setBrowserPhone]);

  const disconnect = () => {
    generation.current++;
    window.clearTimeout(registrationTimer.current);
    const phone = client.current;
    client.current = null;
    setMuted(false);
    setState("offline");
    if (phone) void phone.disconnect().catch(() => {});
  };

  const connect = async () => {
    if (state !== "offline") return;
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      setNotice("In-app audio requires WebRTC and microphone access in this browser.");
      return;
    }
    const attempt = ++generation.current;
    const isCurrent = () => generation.current === attempt;
    setState("connecting");
    setNotice("");
    let stage: "fetch_config" | "websocket" | "register" = "fetch_config";
    try {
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
          sessionDescriptionHandlerFactoryOptions: {
            peerConnectionConfiguration: {
              iceServers: settings.iceServers || [],
            },
          },
        },
        media: { constraints: { audio: true, video: false }, remote: { audio: audio.current } },
        delegate: {
          onRegistered: () => {
            if (!isCurrent()) return;
            window.clearTimeout(registrationTimer.current);
            setState("ready");
            void dialixaApi.verifySipConfiguration().catch((error) => {
              if (isCurrent()) setNotice(`SIP registered, but Dealquix could not save the verification status: ${dialixaError(error)}`);
            });
          },
          onUnregistered: () => {
            if (!isCurrent()) return;
            disconnect();
            setNotice("Your in-app line was unregistered. Connect audio again.");
          },
          onServerDisconnect: () => {
            if (!isCurrent()) return;
            disconnect();
            setNotice("The connection to 9ance was lost. Connect audio again.");
          },
          onCallReceived: () => {
            if (!isCurrent()) return;
            console.info("[Dealquix SIP] Call offer received by browser dialer.");
            setState("incoming");
          },
          onCallAnswered: () => {
            if (!isCurrent()) return;
            console.info("[Dealquix SIP] Browser dialer reports call answered.");
            setState("connected");
          },
          onCallHangup: () => {
            if (!isCurrent()) return;
            console.info("[Dealquix SIP] Call ended by the SIP session.");
            setMuted(false);
            setState("ready");
            setNotice("The SIP call ended. Your line is still registered. If the lead answered but the call ended, check the 9ance call record for the hangup reason.");
          },
        },
      });
      client.current = phone;
      registrationTimer.current = window.setTimeout(() => {
        if (!isCurrent()) return;
        disconnect();
        setNotice("9ance did not confirm audio registration. Try connecting again.");
      }, 15000);

      await phone.connect();
      if (!isCurrent()) { await phone.disconnect().catch(() => {}); return; }
      stage = "register";
      await phone.register();
    } catch (error) {
      if (!isCurrent()) return;
      disconnect();
      const detail = dialixaError(error);
      const prefix = stage === "fetch_config"
        ? "Dealquix could not retrieve your assigned 9ance SIP configuration."
        : stage === "websocket"
          ? "Could not open the 9ance SIP WebSocket connection."
          : "9ance rejected or did not complete SIP registration.";
      setNotice(`${prefix} ${detail}`);
    }
  };

  const answer = async () => {
    if (!client.current || state !== "incoming") return;
    setState("answering");
    setNotice("");
    try {
      await client.current.answer();
      console.info("[Dealquix SIP] Answer request completed in SIP.js.");
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      console.error("[Dealquix SIP] Answer request failed:", detail);
      setState((current) => current === "answering" ? "incoming" : current);
      setNotice(detail
        ? `Could not answer the call: ${detail}`
        : "Could not answer the call. Check microphone permission and browser audio access.");
    }
  };

  const hangUp = async () => {
    try { await client.current?.hangup(); }
    catch { setNotice("Could not end the call. Check your connection and try again."); }
  };

  const toggleMute = () => {
    if (!client.current) return;
    if (muted) client.current.unmute();
    else client.current.mute();
    setMuted(!muted);
  };

  const control = "min-h-11 rounded-lg px-3 py-2 text-sm font-semibold";
  return (
    <section aria-label="In-app audio" className={`space-y-3 rounded-xl border border-outline-variant/30 bg-surface-container-low p-4 ${onDialerPage ? "mb-5" : onCall ? "fixed inset-x-4 bottom-24 z-[70] mx-auto max-w-md shadow-xl" : "hidden"}`}>
      <audio ref={audio} autoPlay aria-label="Remote call audio" />
      <p className="font-semibold">In-app audio</p>
      <p role="status" className="text-sm text-on-surface-variant">
        {state === "offline" ? "Connect your 9ance line to use this device for calls."
          : state === "connecting" ? "Connecting to 9ance…"
          : state === "incoming" ? "9ance is ringing your line."
          : state === "answering" ? "Connecting your microphone…"
          : state === "connected" ? "Audio connected in DealQix."
          : "Line ready. You can call from Leads or the dialer."}
      </p>
      {notice && <p role="alert" className="text-sm text-error">{notice}</p>}
      <div className="flex flex-wrap gap-2">
        {state === "offline" && <button type="button" onClick={() => void connect()} className={`${control} bg-primary text-on-primary`}>Connect audio</button>}
        {state === "ready" && <button type="button" onClick={disconnect} className={`${control} border border-outline-variant`}>Disconnect audio</button>}
        {state === "incoming" && <button type="button" onClick={() => void answer()} className={`${control} bg-primary text-on-primary`}>Answer in CRM</button>}
        {state === "connected" && <button type="button" aria-pressed={muted} onClick={toggleMute} className={`${control} border border-outline-variant`}>{muted ? "Unmute" : "Mute"}</button>}
        {onCall && <button type="button" onClick={() => void hangUp()} className={`${control} bg-error text-on-error`}>{state === "incoming" ? "Decline" : "End call"}</button>}
      </div>
    </section>
  );
}
