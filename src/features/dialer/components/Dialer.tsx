import { ArrowUpRight, CheckCircle2, Delete, Globe2, Grid2X2, Headphones, History, Info, Loader2, Phone } from "lucide-react";
import { maskPhoneNumber } from "@/utils/maskPhoneNumber";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/store/auth.store";
import { useCallStore } from "@/store/call.store";
import { useLead } from "@/features/leads/hooks/useLeads";
import { dialixaApi, dialixaError } from "@/services/dialixaApi";
import { dialerKeys } from "../hooks/useCallHistory";
import { ActiveCallPanel, isFinishedCall } from "./ActiveCallPanel";
import { LeadContextCard } from "./LeadContextCard";
import { RecentDialerCalls } from "./RecentDialerCalls";
import { RecentCallLogsTable } from "./RecentCallLogsTable";

export const Dialer = ({ compact = false, visible = true }: { compact?: boolean; visible?: boolean }) => {
  const user = useAuthStore((s) => s.user);
  const [params, setParams] = useSearchParams();
  const leadId = params.get("leadId") || "";
  const directLead = useLead(leadId || undefined);
  const activeLead = useCallStore((s) => s.activeLead);
  const setActiveLead = useCallStore((s) => s.setActiveLead);
  const setOutgoingCallPending = useCallStore((s) => s.setOutgoingCallPending);
  const selectedLead = leadId ? directLead.data : activeLead;
  const canManage = user?.role === "head" || user?.role === "admin";
  const queryClient = useQueryClient();
  const session = useQuery({ queryKey: ["dialixa", "session", user?._id], queryFn: dialixaApi.session, retry: false });
  const isNineance = session.data?.provider === "9ance";
  const providerName = session.data ? (isNineance ? "9ance" : "Dialixa") : "Cloud";
  const browserPhone = useCallStore((s) => s.browserPhone);
  const audioReady = !!user && browserPhone?.ownerId === user._id && browserPhone.ready;
  const audioBusy = !!user && browserPhone?.ownerId === user._id && browserPhone.busy;
  const liveCall = useQuery({
    queryKey: [...dialerKeys.all, "current-call", user?._id],
    queryFn: dialixaApi.liveCall,
    enabled: (query) => isNineance && !!session.data?.canCall && (visible || audioBusy || !!query.state.data && !isFinishedCall(query.state.data.status)),
    retry: false,
    refetchInterval: (query) => query.state.data && isFinishedCall(query.state.data.status) ? false : 4500,
  });
  const [dismissedCallId, setDismissedCallId] = useState<string | null>(null);
  const activeCall = liveCall.data?.id === dismissedCallId ? null : liveCall.data;
  const useBrowserPhone = session.data?.browserPhone === true;
  const [manualNumber, setNumber] = useState(params.get("phone") || "");
  const number = selectedLead?.phone ?? manualNumber;
  const [redialNumberSelected, setRedialNumberSelected] = useState(Boolean(params.get("phone")));
  const [cooldown, setCooldown] = useState(0);
  const [notice, setNotice] = useState("");
  const [view, setView] = useState<"keypad" | "recent">("keypad");
  const requestId = useRef(crypto.randomUUID());
  const inFlight = useRef(false);
  const call = useMutation({ mutationFn: dialixaApi.call, retry: false });

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const numberIsValid = /^(?:91|0)?[1-9]\d{9}$/.test(number.replace(/[\s().+-]/g, ""));
  const callIsConnected = activeCall?.status === "answered" && activeCall.tracking === "confirmed";
  const startNewRequest = () => {
    requestId.current = crypto.randomUUID();
    call.reset();
    setNotice("");
    if (activeCall) setDismissedCallId(activeCall.id);
  };
  const appendDialpadKey = (key: string) => {
    if (selectedLead || redialNumberSelected || call.isPending || cooldown > 0) return;
    setNumber((current) => current + key);
    setNotice("");
    if (call.isError || call.isSuccess) startNewRequest();
  };
  const handleCall = async () => {
    if (/[#*]/.test(number)) {
      setNotice("Use digits only for an outbound phone number. * and # are not supported as destination-number characters.");
      return;
    }
    if (!numberIsValid || inFlight.current || (useBrowserPhone && !audioReady) || cooldown > 0 || callIsConnected || audioBusy || call.isSuccess || call.isError) return;
    inFlight.current = true;
    setOutgoingCallPending(true);
    window.setTimeout(() => setOutgoingCallPending(false), 45000);
    setNotice("");
    try {
      const response = await call.mutateAsync({ requestId: requestId.current, ...(selectedLead ? { leadId: selectedLead._id } : { number }) });
      setCooldown(response.cooldownSeconds);
      await queryClient.invalidateQueries({ queryKey: dialerKeys.all });
    } catch {
      setOutgoingCallPending(false);
      // Retain the request ID on all failures; never auto-retry an ambiguous call.
      await queryClient.invalidateQueries({ queryKey: dialerKeys.all });
    } finally { inFlight.current = false; }
  };

  const selectRecent = (phone: string, redialLeadId?: string) => {
    if (call.isPending || cooldown > 0 || audioBusy) return;
    setActiveLead(null);
    setNumber(phone);
    setRedialNumberSelected(!redialLeadId);
    startNewRequest();
    setParams(redialLeadId ? { leadId: redialLeadId } : {}, { replace: true });
  };

  const locked = call.isPending || cooldown > 0 || audioBusy;
  const readOnlyNumber = !!selectedLead || redialNumberSelected;
  const callDisabled = !session.data?.canCall || (useBrowserPhone && !audioReady) || !numberIsValid || !!(leadId && !directLead.data) || callIsConnected || audioBusy || call.isPending || call.isSuccess || call.isError || cooldown > 0;
  const clearSelection = () => {
    if (locked) return;
    setActiveLead(null);
    setParams({}, { replace: true });
    setNumber("");
    setRedialNumberSelected(false);
    startNewRequest();
  };
  const keypad = [
    ["1", ""], ["2", "ABC"], ["3", "DEF"],
    ["4", "GHI"], ["5", "JKL"], ["6", "MNO"],
    ["7", "PQRS"], ["8", "TUV"], ["9", "WXYZ"],
    ["*", ""], ["0", "+"], ["#", ""],
  ];

  return <div className={compact ? "text-on-surface" : "space-y-6 text-on-surface"}>
    {!compact && <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-bold tracking-tight">Dialer</h1><p className="mt-1 text-sm text-on-surface-variant">Call customers and keep your conversations connected to the CRM.</p></div>
      <Link to="/dialer/history" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-4 text-sm font-semibold text-primary hover:bg-surface-container-low"><History size={16} />Call history</Link>
    </div>}
    {activeCall && <div className={compact ? "px-5 pt-3" : ""}><ActiveCallPanel compact={compact} key={activeCall.id} call={activeCall} receivedAt={liveCall.dataUpdatedAt} name={activeCall.leadId === selectedLead?._id ? selectedLead?.name : undefined} onDismiss={() => setDismissedCallId(activeCall.id)} stale={liveCall.isError} /></div>}
    <div className={compact ? "" : "grid items-start gap-6 lg:grid-cols-[minmax(320px,420px)_1fr]"}>
      <section className={compact ? "" : "overflow-hidden rounded-2xl border border-outline-variant/30 bg-surface-container-lowest shadow-sm"} aria-label="Customer dialer">
        {compact ? <div className="mx-5 mt-3 grid grid-cols-2 gap-1 rounded-xl bg-surface-container-low p-1" aria-label="Dialer views">
          <button type="button" aria-pressed={view === "keypad"} onClick={() => setView("keypad")} className={`flex h-9 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary ${view === "keypad" ? "bg-surface-container-lowest text-primary shadow-sm" : "text-on-surface-variant hover:text-primary"}`}><Grid2X2 size={15} />Keypad</button>
          <button type="button" aria-pressed={view === "recent"} onClick={() => setView("recent")} className={`flex h-9 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary ${view === "recent" ? "bg-surface-container-lowest text-primary shadow-sm" : "text-on-surface-variant hover:text-primary"}`}><History size={15} />Recent</button>
        </div> : <div className="flex items-center justify-between border-b border-outline-variant/20 px-6 py-4"><h2 className="text-sm font-bold">New call</h2><span className="text-xs text-on-surface-variant">{providerName} agent line</span></div>}

        {compact && view === "recent" ? <div className="px-5 py-4"><RecentDialerCalls enabled={visible} disabled={locked} onSelect={(phone, id) => { selectRecent(phone, id); setView("keypad"); }} /><Link to="/dialer/history" className="mt-4 flex min-h-10 items-center justify-center gap-2 text-xs font-semibold text-primary hover:underline">View all call history<ArrowUpRight size={14} /></Link></div> : <>
          <div className="px-5 pb-3 pt-4 sm:px-6">
            {session.isLoading ? <div role="status" className="flex items-center gap-2 py-3 text-xs text-on-surface-variant"><Loader2 size={15} className="motion-safe:animate-spin" />Checking your line…</div> : session.isError ? <div role="alert" className="mb-3 rounded-xl bg-error-container/40 p-3 text-xs text-error"><p>{dialixaError(session.error)}</p><button type="button" onClick={() => void session.refetch()} className="mt-2 font-semibold underline">Check again</button></div> : !session.data?.canCall ? <div role="status" className="mb-3 flex gap-2 rounded-xl bg-surface-container-low p-3 text-xs leading-5 text-on-surface-variant"><Info size={16} className="mt-0.5 shrink-0" /><div>Your calling line is not assigned yet. Contact your administrator.{canManage && <Link to="/dialer/agents" className="mt-1 block font-semibold text-primary">Manage agent assignments</Link>}</div></div> : null}
            <div className="mb-3 flex items-center justify-between text-xs"><span className="flex items-center gap-1.5 font-medium text-on-surface-variant"><Globe2 size={13} />India <span className="text-outline">+91</span></span><span className="text-outline">{selectedLead ? "CRM contact" : "10-digit number"}</span></div>
            {selectedLead && <p className="mb-1 truncate text-sm font-semibold text-primary">{selectedLead.name}</p>}
            <div className="flex items-center gap-2 border-b border-outline-variant/40 pb-3 focus-within:border-primary">
              <label htmlFor="dialer-number" className="sr-only">Customer phone number</label>
              <input id="dialer-number" aria-label="Customer phone number" type="tel" inputMode="tel" autoComplete="off" maxLength={16} value={readOnlyNumber ? maskPhoneNumber(number) : number} readOnly={readOnlyNumber} disabled={locked} onChange={(e) => { setNumber(e.target.value.replace(/[^0-9+]/g, "")); if (!call.isError && !call.isSuccess) requestId.current = crypto.randomUUID(); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!callDisabled) void handleCall(); } }} placeholder="Enter number" className="h-11 min-w-0 flex-1 bg-transparent text-[26px] font-semibold tracking-wide text-on-surface tabular-nums outline-none placeholder:text-outline/65 disabled:opacity-60" />
              <button type="button" title={readOnlyNumber ? "Choose another number" : "Delete last digit"} aria-label={readOnlyNumber ? "Choose another number" : "Delete last digit"} disabled={!number || locked} onClick={() => readOnlyNumber ? clearSelection() : setNumber((value) => value.slice(0, -1))} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-on-surface-variant hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-30"><Delete size={20} /></button>
            </div>
            {readOnlyNumber ? <button type="button" disabled={locked} onClick={clearSelection} className="mt-3 min-h-9 text-xs font-semibold text-primary hover:underline disabled:opacity-50">Enter another number</button> : <div className="mx-auto mt-3 grid max-w-[280px] grid-cols-3 gap-x-5" aria-label="Phone keypad">
              {keypad.map(([key, letters]) => <button key={key} type="button" onClick={() => appendDialpadKey(key)} disabled={locked || key === "*" || key === "#"} title={key === "*" || key === "#" ? "Not supported for outbound numbers" : undefined} aria-label={`Dial ${key}`} className="flex h-12 flex-col items-center justify-center rounded-xl text-on-surface transition-colors hover:bg-surface-container-low active:bg-surface-container focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-30"><span className="text-2xl font-medium leading-7">{key}</span><span aria-hidden="true" className="h-3 text-[9px] font-semibold tracking-[0.15em] text-outline">{letters}</span></button>)}
            </div>}
          </div>
          <div className="sticky bottom-0 z-10 space-y-3 border-t border-outline-variant/20 bg-surface-container-lowest px-5 pb-4 pt-4 sm:px-6">
            {call.isSuccess && !activeCall && <p role="status" className="flex gap-2 rounded-lg bg-emerald-50 p-3 text-xs leading-5 text-emerald-800"><CheckCircle2 size={16} className="mt-0.5 shrink-0" />{useBrowserPhone ? "Outgoing call requested. Dealquix will connect your browser line automatically." : call.data.message}</p>}
            {call.isError && <p role="alert" className="rounded-lg bg-error-container/40 p-3 text-xs leading-5 text-error">{dialixaError(call.error)}</p>}
            {notice && <p role="alert" className="text-xs text-error">{notice}</p>}
            {(call.isSuccess || call.isError) ? <button type="button" disabled={cooldown > 0 || call.isPending || callIsConnected || audioBusy} onClick={startNewRequest} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary disabled:cursor-not-allowed disabled:opacity-50">{cooldown > 0 ? `New call in ${cooldown}s` : call.isError ? "Checked my line · start a new request" : "Start a new call"}</button> : <button type="button" onClick={() => void handleCall()} disabled={callDisabled} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:bg-surface-container disabled:text-outline">{call.isPending ? <Loader2 size={18} className="motion-safe:animate-spin" /> : <Phone size={18} />}{call.isPending ? "Requesting call…" : "Call customer"}</button>}
            <p className="flex items-center justify-center gap-1.5 text-[11px] leading-4 text-on-surface-variant"><Headphones size={12} className="shrink-0" />{audioBusy ? "Your line is on a call" : useBrowserPhone ? audioReady ? "Audio connected in CRM" : "Connect audio to start calling" : "Your agent phone rings first"}</p>
          </div>
        </>}
      </section>
      {!compact && <div className={locked ? "pointer-events-none opacity-60" : ""} inert={locked}><LeadContextCard phoneNumber={number} onSelectLeadPhone={() => startNewRequest()} /></div>}
    </div>
    {!compact && <RecentCallLogsTable limit={10} onRedial={selectRecent} />}
  </div>;
};

export default Dialer;
