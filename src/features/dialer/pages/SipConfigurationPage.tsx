import { CheckCircle2, Phone, ShieldCheck } from "lucide-react";

export default function SipConfigurationPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div>
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary"><Phone size={17} /> DIALER SETTINGS</div>
        <h1 className="text-2xl font-bold text-on-surface sm:text-3xl">Calling Configuration</h1>
        <p className="mt-2 max-w-2xl text-sm text-on-surface-variant">Your 9ance calling connection is managed automatically by Dealquix. No separate SIP credentials or employee 9ance login are required.</p>
      </div>
      <section className="rounded-2xl border border-outline-variant/50 bg-surface-container-low p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-primary/10 p-3 text-primary"><ShieldCheck size={22} /></div>
          <div><h2 className="font-bold text-on-surface">Automatic 9ance connection</h2><p className="text-xs text-on-surface-variant">Secure server-to-server calling</p></div>
        </div>
        <div className="mt-5 flex items-start gap-3 rounded-xl bg-surface p-4 text-sm leading-6 text-on-surface-variant">
          <CheckCircle2 size={19} className="mt-0.5 shrink-0 text-primary" />
          <div><p className="font-semibold text-on-surface">No manual SIP setup needed</p><p>Dealquix uses its secure 9ance API connection and the agent assigned to your CRM account. When you select Call now, the backend sends the request to 9ance.</p></div>
        </div>
        <p className="mt-4 text-sm text-on-surface-variant">Keep your assigned 9ance agent phone available to answer the call, then speak with the customer through that phone.</p>
      </section>
    </div>
  );
}
