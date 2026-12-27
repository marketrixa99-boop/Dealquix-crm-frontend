import { useState } from "react";
import { CheckCircle2, CircleAlert, LoaderCircle, Phone, ShieldCheck } from "lucide-react";
import { dialixaApi, dialixaError } from "@/services/dialixaApi";

type Notice = { type: "success" | "error" | "info"; text: string };

export default function SipConfigurationPage() {
  const [checking, setChecking] = useState(false);\n  const [email, setEmail] = useState("");\n  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);

  const checkConnection = async () => {
    setChecking(true);
    setNotice({ type: "info", text: "Fetching your assigned 9ance SIP settings…" });
    let phone: any = null;
    try {
      const settings = await dialixaApi.employeeBrowserPhone({ email: email.trim(), password });\n      setPassword("");
      const { Web } = await import("sip.js");
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error("9ance did not confirm SIP registration within 20 seconds.")), 20000);
        phone = new Web.SimpleUser(settings.websocket, {
          aor: settings.aor,
          userAgentOptions: {
            authorizationUsername: settings.username,
            authorizationPassword: settings.password,
            logBuiltinEnabled: false,
            logConfiguration: false,
            sessionDescriptionHandlerFactoryOptions: {
              peerConnectionConfiguration: { iceServers: settings.iceServers || [] },
            },
          },
          media: { constraints: { audio: true, video: false } },
          delegate: {
            onRegistered: () => { window.clearTimeout(timer); resolve(); },
          },
        });
        void (async () => {
          try { await phone.connect(); await phone.register(); }
          catch (error) { window.clearTimeout(timer); reject(error); }
        })();
      });
      await phone.disconnect();
      phone = null;
      setNotice({ type: "success", text: "9ance SIP registration succeeded. Your browser audio line is ready to connect from the Dialer." });
    } catch (error) {
      if (phone) await phone.disconnect().catch(() => undefined);
      setNotice({ type: "error", text: dialixaError(error) });
    } finally { setChecking(false); }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div>
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary"><Phone size={17} /> DIALER SETTINGS</div>
        <h1 className="text-2xl font-bold text-on-surface sm:text-3xl">SIP Configuration</h1>
        <p className="mt-2 max-w-2xl text-sm text-on-surface-variant">Sign in with your individual 9ance account. Dealquix securely requests the SIP configuration for your assigned agent; your password is sent only to the Dealquix backend over HTTPS and is not stored.</p>
      </div>
      <section className="rounded-2xl border border-outline-variant/50 bg-surface-container-low p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-primary/10 p-3 text-primary"><ShieldCheck size={22} /></div>
          <div><h2 className="font-bold text-on-surface">Automatic 9ance configuration</h2><p className="text-xs text-on-surface-variant">Connection details are fetched securely for your assigned agent.</p></div>
        </div>
        <div className="mt-5 rounded-xl bg-surface p-4 text-sm leading-6 text-on-surface-variant">
          <p>• Use your own 9ance login, not the shared admin account.</p>\n          <p>• No manual SIP URI or WebSocket entry.</p>
          <p>• SIP credentials are requested from 9ance through the Dealquix backend.</p>
          <p>• This check only registers your browser line. It does not call a customer or change agent assignments.</p>
        </div>
        {notice && <div role="status" className={`mt-4 flex items-start gap-2 rounded-xl p-3 text-sm ${notice.type === "error" ? "bg-red-500/10 text-red-600" : notice.type === "success" ? "bg-emerald-500/10 text-emerald-600" : "bg-primary/10 text-primary"}`}>
          {notice.type === "success" ? <CheckCircle2 size={18} className="mt-0.5 shrink-0" /> : notice.type === "error" ? <CircleAlert size={18} className="mt-0.5 shrink-0" /> : <LoaderCircle size={18} className="mt-0.5 shrink-0 animate-spin" />}
          <span>{notice.text}</span>
        </div>}
        <div className="mt-5 grid max-w-xl gap-3">
          <label className="grid gap-1 text-sm font-medium text-on-surface">9ance login email
            <input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} disabled={checking} placeholder="Your 9ance email" className="min-h-11 rounded-xl border border-outline-variant bg-surface px-3 text-sm" />
          </label>
          <label className="grid gap-1 text-sm font-medium text-on-surface">9ance password
            <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} disabled={checking} placeholder="Your 9ance password" className="min-h-11 rounded-xl border border-outline-variant bg-surface px-3 text-sm" />
          </label>
        </div>
        <button type="button" disabled={checking || !email.trim() || !password} onClick={() => void checkConnection()} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-50">
          {checking && <LoaderCircle size={16} className="animate-spin" />}{checking ? "Checking 9ance connection…" : "Check 9ance SIP Connection"}
        </button>
      </section>
    </div>
  );
}
