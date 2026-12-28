import { useEffect, useState } from "react";
import type { LiveDialerCall } from "@/services/dialixaApi";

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

export function ActiveCallPanel({ call, receivedAt, name, onDismiss, stale, compact = false }: {
  call: LiveDialerCall; receivedAt: number; name?: string; onDismiss: () => void; stale: boolean; compact?: boolean;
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

  if (compact) {
    return (
      <section aria-label="Current call" className="flex items-center gap-3 rounded-xl bg-primary px-3.5 py-2.5 text-on-primary shadow-sm">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{finished ? "call_end" : connected ? "headset_mic" : "ring_volume"}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h2 className="truncate text-sm font-semibold leading-tight">{name || "Customer"}</h2>
            {call.lastFour && <span className="shrink-0 font-mono text-[11px] opacity-80">•••• {call.lastFour}</span>}
          </div>
          <p role="status" className="mt-0.5 truncate text-xs font-medium opacity-95">
            {statusLabel[call.status]}
            {!finished && (stale || call.tracking === "unavailable") ? " · Updates unavailable"
              : !finished && !stale && call.tracking === "waiting" ? " · Waiting for 9ance"
              : !finished && connected && !call.answeredAt ? " · Waiting for time"
              : ""}
          </p>
        </div>
        {showTimer && <p role="timer" aria-label="Talk time" className="shrink-0 font-mono text-sm font-semibold tabular-nums">{formatTalkTime(seconds)}</p>}
        {finished && (
          <button type="button" aria-label="Dismiss completed call" onClick={onDismiss} className="shrink-0 rounded-lg p-1 hover:bg-white/15">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
          </button>
        )}
      </section>
    );
  }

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
