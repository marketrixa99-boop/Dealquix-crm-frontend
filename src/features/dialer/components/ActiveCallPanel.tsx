import { useEffect, useState } from "react";
import type { LiveDialerCall } from "@/services/nineanceApi";

const statusLabel: Record<LiveDialerCall["status"], string> = {
  requested: "Calling agent",
  started: "Ringing",
  answered: "Connected",
  ended: "Call ended",
  missed: "No answer",
  failed: "Call failed",
  rejected: "Call declined",
};

export const isFinishedCall = (status: LiveDialerCall["status"]) =>
  ["ended", "missed", "failed", "rejected"].includes(status);

function formatTalkTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function ActiveCallPanel({ call, receivedAt, name, onDismiss, stale }: {
  call: LiveDialerCall; receivedAt: number; name?: string; onDismiss: () => void; stale: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  const finished = isFinishedCall(call.status);
  const connected = call.status === "answered";
  useEffect(() => {
    if (!connected || !call.answeredAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [connected, call.answeredAt]);

  const elapsedAtSync = call.answeredAt ? Date.parse(call.serverTime) - Date.parse(call.answeredAt) : 0;
  const seconds = finished ? call.talkSeconds
    : connected && call.answeredAt ? Math.max(0, Math.floor((elapsedAtSync + Math.max(0, now - receivedAt)) / 1000)) : 0;
  const showTimer = finished || (connected && !!call.answeredAt);

  return (
    <section aria-label="Current call" className="relative rounded-2xl bg-primary px-5 py-6 text-center text-on-primary shadow-sm">
      {finished && <button type="button" aria-label="Dismiss completed call" onClick={onDismiss}
        className="absolute right-3 top-3 rounded-lg p-2 hover:bg-white/15"><span className="material-symbols-outlined" aria-hidden="true">close</span></button>}
      <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-white/15">
        <span className="material-symbols-outlined" aria-hidden="true">{finished ? "call_end" : connected ? "headset_mic" : "ring_volume"}</span>
      </div>
      <h2 className="text-lg font-semibold">{name || "Customer"}</h2>
      {call.lastFour && <p className="mt-1 font-mono text-sm opacity-85">•••• {call.lastFour}</p>}
      <p role="status" className="mt-3 font-semibold">{statusLabel[call.status]}</p>
      {showTimer && <p role="timer" aria-label="Talk time" className="mt-1 font-mono text-3xl font-semibold tabular-nums">{formatTalkTime(seconds)}</p>}
      {!finished && (stale || call.tracking === "unavailable") && <p className="mt-2 text-sm opacity-85">Live updates are temporarily unavailable.</p>}
      {!finished && !stale && call.tracking === "waiting" && <p className="mt-2 text-sm opacity-85">Waiting for 9ance to confirm the call status.</p>}
      {!finished && connected && !call.answeredAt && <p className="mt-2 text-sm opacity-85">Waiting for the answer time.</p>}
    </section>
  );
}
