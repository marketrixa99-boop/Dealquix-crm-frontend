import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, Phone, RefreshCw, ShieldCheck } from "lucide-react";
import { dialixaApi, dialixaError, type SipConfigurationStatus } from "@/services/dialixaApi";

export default function SipConfigurationPage() {
  const [status, setStatus] = useState<SipConfigurationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setStatus(await dialixaApi.sipStatus());
    } catch (reason) {
      setError(dialixaError(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div>
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary"><Phone size={17} /> DIALER SETTINGS</div>
        <h1 className="text-2xl font-bold text-on-surface sm:text-3xl">SIP Configuration</h1>
        <p className="mt-2 max-w-2xl text-sm text-on-surface-variant">Your SIP line is configured automatically when an administrator assigns your 9ance agent. You do not need to enter a username or password here.</p>
      </div>

      <section className="rounded-2xl border border-outline-variant/50 bg-surface-container-low p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <div className="rounded-xl bg-primary/10 p-3 text-primary"><ShieldCheck size={22} /></div>
          <div><h2 className="font-bold text-on-surface">Your employee SIP line</h2><p className="text-xs text-on-surface-variant">Only the SIP account assigned to your Dealquix profile can be used.</p></div>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-on-surface-variant"><Loader2 className="animate-spin" size={16}/> Checking your SIP configuration…</div>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-surface px-3 py-1.5">9ance agent: {status?.agentAssigned ? "Assigned" : "Not assigned"}</span>
              <span className="rounded-full bg-surface px-3 py-1.5">SIP credentials: {status?.configured ? "Configured automatically" : "Not configured"}</span>
              <span className="rounded-full bg-surface px-3 py-1.5">Registration: {status?.verified ? "Verified" : "Not yet verified"}</span>
            </div>
            {status?.username && <p className="mb-4 text-sm text-on-surface-variant">SIP username: <span className="font-semibold text-on-surface">{status.username}</span></p>}
            {!status?.agentAssigned && <p className="rounded-lg bg-error/10 p-3 text-sm text-error">Ask your administrator to assign your 9ance agent in Dealquix.</p>}
            {status?.agentAssigned && !status.configured && <p className="rounded-lg bg-surface-container p-3 text-sm text-on-surface-variant">Your agent is assigned, but its SIP settings are not configured yet. Ask your administrator to check the backend 9ance SIP settings and reassign the agent.</p>}
            {status?.configured && !status.verified && <p className="rounded-lg bg-surface-container p-3 text-sm text-on-surface-variant">Your SIP settings are ready. Open the Dialer and select Connect audio to test registration.</p>}
            {status?.verified && <p className="flex items-center gap-2 rounded-lg bg-surface-container p-3 text-sm text-on-surface-variant"><CheckCircle2 size={17} className="text-primary"/> Your SIP line has registered successfully before.</p>}
          </>
        )}
        {error && <p role="alert" className="mt-4 text-sm text-error">{error}</p>}
        <button type="button" onClick={() => void refresh()} disabled={loading} className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg border border-outline-variant px-4 py-2 text-sm font-semibold text-on-surface disabled:opacity-50">
          {loading ? <Loader2 size={16} className="animate-spin"/> : <RefreshCw size={16}/>} Refresh status
        </button>
      </section>

      <div className="rounded-xl bg-surface-container-low p-4 text-sm leading-6 text-on-surface-variant">
        Your SIP password is generated from the SIP username according to the configuration confirmed by 9ance support. Dealquix encrypts it on the backend and does not display or return it in this settings page.
      </div>
    </div>
  );
}
