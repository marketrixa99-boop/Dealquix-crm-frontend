import { CheckCircle2, Mic, Phone, ShieldCheck } from "lucide-react";

export default function SipConfigurationPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div>
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary"><Phone size={17} /> DIALER SETTINGS</div>
        <h1 className="text-2xl font-bold text-on-surface sm:text-3xl">Browser Calling</h1>
        <p className="mt-2 max-w-2xl text-sm text-on-surface-variant">Dealquix connects your assigned 9ance agent line automatically. You do not need to enter separate 9ance login or SIP credentials.</p>
      </div>
      <section className="rounded-2xl border border-outline-variant/50 bg-surface-container-low p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-primary/10 p-3 text-primary"><ShieldCheck size={22} /></div>
          <div><h2 className="font-bold text-on-surface">Automatic secure connection</h2><p className="text-xs text-on-surface-variant">Your own assigned 9ance agent only</p></div>
        </div>
        <div className="mt-5 flex items-start gap-3 rounded-xl bg-surface p-4 text-sm leading-6 text-on-surface-variant">
          <CheckCircle2 size={19} className="mt-0.5 shrink-0 text-primary" />
          <div><p className="font-semibold text-on-surface">No manual SIP setup</p><p>Dealquix securely requests the browser-phone configuration for your assigned agent from 9ance. Your SIP credentials are not shared with other employees.</p></div>
        </div>
        <div className="mt-4 flex items-start gap-3 rounded-xl bg-surface p-4 text-sm leading-6 text-on-surface-variant">
          <Mic size={19} className="mt-0.5 shrink-0 text-primary" />
          <div><p className="font-semibold text-on-surface">Use your computer for calls</p><p>Open the Dialer and connect audio. Allow microphone access in your browser. Once your line is registered, you can handle calls using your computer's microphone and speakers.</p></div>
        </div>
      </section>
    </div>
  );
}
