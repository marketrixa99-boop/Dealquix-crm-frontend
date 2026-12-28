import { CommunicationsTabs } from "@/features/teamChat/CommunicationsHub";
import { ArrowUpRight, Minus, Phone } from "lucide-react";
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "react-router";
import { dialixaApi } from "@/services/dialixaApi";
import { useCallStore } from "@/store/call.store";
import { useCommunicationsStore } from "@/store/communications.store";
import { BrowserPhone } from "./BrowserPhone";
import Dialer from "./Dialer";

// One mounted dialer and one SIP client across dashboard navigation.
export function PhoneWorkspace({ ownerId }: { ownerId: string }) {
  const { pathname } = useLocation();
  const fullPage = pathname === "/dialer";
  const panel = useCommunicationsStore((s) => s.panel);
  const setPanel = useCommunicationsStore((s) => s.setPanel);
  const busy = useCallStore((s) => s.browserPhone?.ownerId === ownerId && s.browserPhone.busy);
  const open = panel === "dialer";
  const ready = useCallStore((s) => s.browserPhone?.ownerId === ownerId && s.browserPhone.ready);
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (open && !fullPage) panelRef.current?.querySelector<HTMLInputElement>("input:not(:disabled)")?.focus({ preventScroll: true });
  }, [open, fullPage]);
  const session = useQuery({ queryKey: ["dialixa", "session", ownerId], queryFn: dialixaApi.session, retry: false, staleTime: 30000 });
  useEffect(() => { if (busy) setPanel("dialer"); }, [busy, setPanel]);
  const close = () => { setPanel(null); requestAnimationFrame(() => document.getElementById("communications-trigger")?.focus()); };

  return <>
    <section ref={panelRef} id="floating-dialer" role={fullPage ? undefined : "dialog"} aria-label="Cloud dialer" hidden={!fullPage && !open} style={!fullPage && !open ? { display: "none" } : undefined} onKeyDown={(e) => { if (e.key === "Escape" && !fullPage) close(); }} className={fullPage ? "mx-auto max-w-7xl space-y-5" : "fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] right-4 z-[60] flex max-h-[calc(100dvh-3rem-env(safe-area-inset-bottom))] w-[calc(100vw-2rem)] max-w-[360px] origin-bottom-right flex-col overflow-hidden rounded-2xl border border-outline-variant/40 bg-surface-container-lowest text-on-surface shadow-[0_16px_64px_-12px_rgba(11,28,48,0.25)] sm:right-6"}>
      {!fullPage && <header className="flex shrink-0 items-center justify-between gap-3 border-b border-outline-variant/25 px-5 py-3">
        <div className="flex min-w-0 items-center gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/8 text-primary"><Phone size={19} /></div><div><h2 className="text-sm font-bold tracking-tight">Calls & chat</h2><p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-on-surface-variant"><span className={`h-1.5 w-1.5 rounded-full ${busy ? "bg-primary" : session.data?.canCall && (!session.data.browserPhone || ready) ? "bg-emerald-500" : "bg-outline/60"}`} />{busy ? "On a call" : session.isLoading ? "Checking line…" : !session.data?.canCall ? "Line unavailable" : session.data.browserPhone && !ready ? "Audio not connected" : "Ready to call"}</p></div></div>
        <div className="flex items-center gap-1"><Link to="/dialer" title="Open full dialer" aria-label="Open full dialer" className="grid h-8 w-8 place-items-center rounded-lg text-on-surface-variant hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary"><ArrowUpRight size={17} /></Link><button type="button" title="Minimize dialer" aria-label="Minimize dialer" onClick={close} className="grid h-8 w-8 place-items-center rounded-lg text-on-surface-variant hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary"><Minus size={18} /></button></div>
      </header>}
      {!fullPage && <CommunicationsTabs />}
      <div className={fullPage ? "space-y-5" : "min-h-0 overflow-y-auto overscroll-contain"}>
        {session.data?.browserPhone && session.data.canCall && <BrowserPhone ownerId={ownerId} onDialerPage={fullPage || open} embedded compact={!fullPage} />}
        <Dialer compact={!fullPage} visible={fullPage || open} />
      </div>
    </section>
  </>;
}
