import { useEffect, useState } from "react";
import { CheckCircle2, CircleAlert, Eye, EyeOff, LoaderCircle, LockKeyhole, Phone, ShieldCheck } from "lucide-react";
import { dialixaApi, dialixaError } from "@/services/dialixaApi";

type SipStatus = { agentAssigned: boolean; configured: boolean; verified: boolean; username: string | null; sipUri: string | null; websocketUrl: string | null; verifiedAt: string | null };
const field = "w-full rounded-xl border border-outline-variant bg-surface px-4 py-3 text-sm text-on-surface outline-none focus:border-primary focus:ring-2 focus:ring-primary/15";
const label = "mb-1.5 block text-sm font-semibold text-on-surface";

export default function SipConfigurationPage() {
  const [status, setStatus] = useState<SipStatus | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [uri, setUri] = useState("");
  const [websocketUrl, setWebsocketUrl] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [notice, setNotice] = useState<{type:"success"|"error"|"info";text:string}|null>(null);

  const refresh = async () => {
    const next = await dialixaApi.sipStatus();
    setStatus(next);
    setUsername(next.username || "");
    setUri(next.sipUri || "");
    setWebsocketUrl(next.websocketUrl || "");
  };
  useEffect(() => { void refresh().catch((e) => setNotice({type:"error",text:dialixaError(e)})).finally(() => setLoading(false)); }, []);

  const saveAndVerify = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!status?.agentAssigned) return;
    setSaving(true); setNotice(null);
    let phone: any = null;
    try {
      await dialixaApi.saveSipConfiguration({username,password,uri,websocketUrl});
      setPassword("");
      setNotice({type:"info",text:"Details saved securely. Checking SIP registration…"});
      const { Web } = await import("sip.js");
      await new Promise<void>((resolve,reject) => {
        const timer = window.setTimeout(() => reject(new Error("9ance did not confirm SIP registration within 20 seconds.")),20000);
        phone = new Web.SimpleUser(websocketUrl,{
          aor:uri,
          userAgentOptions:{authorizationUsername:username,authorizationPassword:password,logBuiltinEnabled:false,logConfiguration:false},
          media:{constraints:{audio:true,video:false}},
          delegate:{onRegistered:()=>{window.clearTimeout(timer);resolve();}}
        });
        void (async()=>{try{await phone.connect();await phone.register();}catch(e){window.clearTimeout(timer);reject(e);}})();
      });
      await dialixaApi.verifySipConfiguration();
      await phone.disconnect(); phone=null;
      await refresh();
      setNotice({type:"success",text:"SIP registration verified. Your Dealquix line is ready for browser audio."});
    } catch (error) {
      if(phone) await phone.disconnect().catch(()=>{});
      await refresh().catch(()=>{});
      setNotice({type:"error",text:dialixaError(error)+" The line remains disabled until registration succeeds."});
    } finally {setSaving(false);}
  };

  const removeConfiguration = async () => {
    if(!window.confirm("Remove this SIP configuration from your Dealquix account?")) return;
    setRemoving(true);setNotice(null);
    try {await dialixaApi.deleteSipConfiguration();setPassword("");await refresh();setNotice({type:"success",text:"SIP configuration removed. Browser calling is disabled."});}
    catch(e){setNotice({type:"error",text:dialixaError(e)});}
    finally{setRemoving(false);}
  };

  return <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
    <div><div className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary"><Phone size={17}/> DIALER SETTINGS</div><h1 className="text-2xl font-bold text-on-surface sm:text-3xl">SIP Configuration</h1><p className="mt-2 max-w-2xl text-sm text-on-surface-variant">Connect the SIP line issued to you by 9ance. Dealquix checks registration before enabling browser audio.</p></div>
    <section className="rounded-2xl border border-outline-variant/50 bg-surface-container-low p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="rounded-xl bg-primary/10 p-3 text-primary"><LockKeyhole size={22}/></div><div><h2 className="font-bold text-on-surface">Your SIP account</h2><p className="text-xs text-on-surface-variant">Credentials are encrypted before storage.</p></div></div>{status?.verified?<span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-600"><CheckCircle2 size={15}/> Verified</span>:<span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-600"><CircleAlert size={15}/> Not verified</span>}</div>
      {loading?<div className="flex items-center gap-2 py-10 text-sm text-on-surface-variant"><LoaderCircle className="animate-spin" size={18}/> Loading SIP status…</div>:!status?.agentAssigned?<div className="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm"><strong>9ance agent not assigned.</strong><p className="mt-1 text-on-surface-variant">Ask your administrator to assign your 9ance agent in Dialer → Agent Management first.</p></div>:
      <form onSubmit={saveAndVerify} className="mt-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className={label} htmlFor="sip-username">SIP username</label><input id="sip-username" className={field} autoComplete="username" required value={username} onChange={e=>setUsername(e.target.value)} placeholder="Username from 9ance"/></div>
          <div><label className={label} htmlFor="sip-password">SIP password</label><div className="relative"><input id="sip-password" className={field+" pr-12"} type={showPassword?"text":"password"} autoComplete="new-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="SIP password"/><button type="button" aria-label={showPassword?"Hide password":"Show password"} onClick={()=>setShowPassword(v=>!v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant">{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></div>
          <div><label className={label} htmlFor="sip-uri">SIP URI / address</label><input id="sip-uri" className={field} required value={uri} onChange={e=>setUri(e.target.value)} placeholder="sip:username@provider-domain"/><p className="mt-1 text-xs text-on-surface-variant">Copy the complete SIP URI supplied by 9ance.</p></div>
          <div><label className={label} htmlFor="sip-ws">SIP WebSocket URL</label><input id="sip-ws" className={field} type="url" required value={websocketUrl} onChange={e=>setWebsocketUrl(e.target.value)} placeholder="wss://…"/><p className="mt-1 text-xs text-on-surface-variant">Use the secure WSS address supplied by 9ance.</p></div>
        </div>
        <div className="rounded-xl bg-surface p-3 text-xs leading-5 text-on-surface-variant"><ShieldCheck className="mr-1 inline-block" size={15}/> Each SIP username can be linked to only one Dealquix account. Passwords are not shown again after saving or written to application logs. Saving alone does not enable calling; SIP registration must succeed.</div>
        {notice&&<p role="status" className={"rounded-xl p-3 text-sm "+(notice.type==="error"?"bg-red-500/10 text-red-600":notice.type==="success"?"bg-emerald-500/10 text-emerald-600":"bg-primary/10 text-primary")}>{notice.text}</p>}
        <div className="flex flex-wrap gap-3"><button disabled={saving||!password.trim()} type="submit" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-50">{saving&&<LoaderCircle size={16} className="animate-spin" />}{saving?"Checking registration…":"Save & Verify SIP"}</button>{status.configured&&<button disabled={removing||saving} type="button" onClick={()=>void removeConfiguration()} className="min-h-11 rounded-xl border border-outline-variant px-5 py-2.5 text-sm font-semibold text-on-surface disabled:opacity-50">{removing?"Removing…":"Remove SIP account"}</button>}</div>
      </form>}
    </section>
    <p className="text-xs leading-5 text-on-surface-variant">9ance must provide the SIP URI and secure WebSocket server address in addition to the username and password. Dealquix will not guess or hardcode provider server details.</p>
  </div>;
}
