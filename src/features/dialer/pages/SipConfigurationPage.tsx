import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, LockKeyhole, Phone, Save, ShieldCheck } from "lucide-react";
import { dialixaApi, dialixaError, type SipConfigurationStatus } from "@/services/dialixaApi";

const WEBSOCKET_URL = "wss://sip.rpdigitalphone.com:5000";

export default function SipConfigurationPage() {
  const [status, setStatus] = useState<SipConfigurationStatus | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [uri, setUri] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    dialixaApi.sipStatus().then((data) => {
      if (!active) return;
      setStatus(data);
      setUsername(data.username || "");
      setUri(data.sipUri || "");
    }).catch((reason) => {
      if (active) setError(dialixaError(reason));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true); setError(""); setMessage("");
    try {
      const data = await dialixaApi.saveSipConfiguration({ username, password, uri, websocketUrl: WEBSOCKET_URL });
      setStatus(data); setPassword("");
      setMessage("SIP credentials saved securely. Open the Dialer and connect audio to test registration.");
    } catch (reason) { setError(dialixaError(reason)); }
    finally { setSaving(false); }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div>
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary"><Phone size={17} /> DIALER SETTINGS</div>
        <h1 className="text-2xl font-bold text-on-surface sm:text-3xl">SIP Configuration</h1>
        <p className="mt-2 max-w-2xl text-sm text-on-surface-variant">Enter the SIP credentials assigned to your own employee account. Dealquix encrypts your password and keeps it private.</p>
      </div>

      <section className="rounded-2xl border border-outline-variant/50 bg-surface-container-low p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <div className="rounded-xl bg-primary/10 p-3 text-primary"><ShieldCheck size={22} /></div>
          <div><h2 className="font-bold text-on-surface">Your employee SIP line</h2><p className="text-xs text-on-surface-variant">Credentials are linked to your signed-in Dealquix account.</p></div>
        </div>

        {loading ? <div className="flex items-center gap-2 text-sm text-on-surface-variant"><Loader2 className="animate-spin" size={16}/> Loading SIP settings…</div> : (
          <>
            {status && <div className="mb-4 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-surface px-3 py-1.5">Agent: {status.agentAssigned ? "Assigned" : "Not assigned"}</span>
              <span className="rounded-full bg-surface px-3 py-1.5">Credentials: {status.configured ? "Saved" : "Not saved"}</span>
              <span className="rounded-full bg-surface px-3 py-1.5">Registration: {status.verified ? "Verified" : "Not verified"}</span>
            </div>}
            {!status?.agentAssigned && <p className="mb-4 rounded-lg bg-error/10 p-3 text-sm text-error">A 9ance agent must be assigned to your Dealquix employee account before SIP credentials can be saved.</p>}
            <form onSubmit={save} className="space-y-4">
              <label className="block space-y-1.5 text-sm font-medium text-on-surface">SIP Username
                <input required autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} className="w-full rounded-lg border border-outline-variant bg-surface px-3 py-2.5 outline-none focus:border-primary" placeholder="Enter your SIP username"/>
              </label>
              <label className="block space-y-1.5 text-sm font-medium text-on-surface">SIP Password
                <input required type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-lg border border-outline-variant bg-surface px-3 py-2.5 outline-none focus:border-primary" placeholder="Enter your SIP password"/>
              </label>
              <label className="block space-y-1.5 text-sm font-medium text-on-surface">SIP URI
                <input required value={uri} onChange={(e) => setUri(e.target.value)} className="w-full rounded-lg border border-outline-variant bg-surface px-3 py-2.5 outline-none focus:border-primary" placeholder="sip:username@domain"/>
              </label>
              <label className="block space-y-1.5 text-sm font-medium text-on-surface">SIP WebSocket URL
                <input readOnly value={WEBSOCKET_URL} className="w-full rounded-lg border border-outline-variant bg-surface-container px-3 py-2.5 text-on-surface-variant"/>
              </label>
              {error && <p role="alert" className="text-sm text-error">{error}</p>}
              {message && <p role="status" className="text-sm text-primary">{message}</p>}
              <button type="submit" disabled={saving || !status?.agentAssigned || !username.trim() || !password || !uri.trim()} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? <Loader2 size={16} className="animate-spin"/> : <Save size={16}/>} Save SIP Configuration
              </button>
            </form>
          </>
        )}
      </section>
      <div className="flex items-start gap-3 rounded-xl bg-surface-container-low p-4 text-sm leading-6 text-on-surface-variant">
        <LockKeyhole size={19} className="mt-0.5 shrink-0 text-primary"/>
        <p>Your password is encrypted on the server and is never returned by the settings API. Only your own signed-in account can use these credentials. The line is marked verified only after SIP registration succeeds in the browser.</p>
      </div>
      <div className="flex items-start gap-3 rounded-xl bg-surface-container-low p-4 text-sm leading-6 text-on-surface-variant">
        <CheckCircle2 size={19} className="mt-0.5 shrink-0 text-primary"/>
        <p>After saving, open the CRM Dialer and select Connect audio. Your browser will ask for microphone permission when needed.</p>
      </div>
    </div>
  );
}
