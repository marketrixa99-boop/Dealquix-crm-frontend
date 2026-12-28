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
import { RecentCallLogsTable } from "./RecentCallLogsTable";

export const Dialer = () => {
  const user = useAuthStore((s) => s.user);
  const [params, setParams] = useSearchParams();
  const leadId = params.get("leadId") || "";
  const directLead = useLead(leadId || undefined);
  const activeLead = useCallStore((s) => s.activeLead);
  const setActiveLead = useCallStore((s) => s.setActiveLead);
  const selectedLead = leadId ? directLead.data : activeLead;
  const isEmployee = user?.role === "employee";
  const canManage = user?.role === "head" || user?.role === "admin";
  const queryClient = useQueryClient();
  const session = useQuery({ queryKey: ["dialixa", "session", user?._id], queryFn: dialixaApi.session, retry: false });
  const isNineance = session.data?.provider === "9ance";
  const providerName = isNineance ? "9ance" : "Dialixa";
  const liveCall = useQuery({
    queryKey: [...dialerKeys.all, "current-call", user?._id],
    queryFn: dialixaApi.liveCall,
    enabled: isNineance && !!session.data?.canCall,
    retry: false,
    refetchInterval: (query) => query.state.data && isFinishedCall(query.state.data.status) ? false : 4500,
  });
  const [dismissedCallId, setDismissedCallId] = useState<string | null>(null);
  const activeCall = liveCall.data?.id === dismissedCallId ? null : liveCall.data;
  const browserPhone = useCallStore((s) => s.browserPhone);
  const audioReady = !!user && browserPhone?.ownerId === user._id && browserPhone.ready;
  const audioBusy = !!user && browserPhone?.ownerId === user._id && browserPhone.busy;
  const useBrowserPhone = session.data?.browserPhone === true;
  const [number, setNumber] = useState(params.get("phone") || "");
  const [redialNumberSelected, setRedialNumberSelected] = useState(Boolean(params.get("phone")));
  const [cooldown, setCooldown] = useState(0);
  const [notice, setNotice] = useState("");
  const requestId = useRef(crypto.randomUUID());
  const inFlight = useRef(false);
  const call = useMutation({ mutationFn: dialixaApi.call, retry: false });

  useEffect(() => {
    if (selectedLead) setNumber(`${selectedLead.phoneCountryCode}${selectedLead.phone}`);
  }, [selectedLead]);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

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
  const clearDialedNumber = () => {
    if (selectedLead || redialNumberSelected || call.isPending || cooldown > 0) return;
    setNumber("");
    setNotice("");
    if (call.isError || call.isSuccess) startNewRequest();
  };
  const handleCall = async () => {
    if (/[#*]/.test(number)) {
      setNotice("Use digits only for an outbound phone number. * and # are not supported as destination-number characters.");
      return;
    }
    if (inFlight.current || (useBrowserPhone && !audioReady) || cooldown > 0 || callIsConnected || audioBusy || (isEmployee && !selectedLead) || call.isSuccess || call.isError) return;
    inFlight.current = true;
    setNotice("");
    try {
      const response = await call.mutateAsync({ requestId: requestId.current, ...(selectedLead ? { leadId: selectedLead._id } : { number }) });
      setCooldown(response.cooldownSeconds);
      await queryClient.invalidateQueries({ queryKey: dialerKeys.all });
    } catch {
      // Retain the request ID on all failures; never auto-retry an ambiguous call.
      await queryClient.invalidateQueries({ queryKey: dialerKeys.all });
    } finally { inFlight.current = false; }
  };

  return <div className="space-y-6 text-on-surface">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/20 pb-4">
      <div><h1 className="text-2xl font-bold">{providerName} dialer</h1><p className="mt-1 text-sm text-on-surface-variant">Request a call from your assigned agent extension.</p></div>
      {canManage && !isNineance && <Link to="/dialer/numbers" className="text-sm font-bold text-primary hover:underline">Dialer setup</Link>}
    </div>
    {activeCall && <ActiveCallPanel
      key={activeCall.id}
      call={activeCall}
      receivedAt={liveCall.dataUpdatedAt}
      name={activeCall.leadId === selectedLead?._id ? selectedLead?.name : undefined}
      onDismiss={() => setDismissedCallId(activeCall.id)}
      stale={liveCall.isError}
    />}
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
      <section className="rounded-2xl border border-outline-variant/30 bg-surface p-6 space-y-5">
        <h2 className="text-lg font-bold">Click to call</h2>
        {session.isLoading ? <p>Checking dialer access…</p> : session.isError ? <div role="alert" className="space-y-2 text-sm text-rose-600"><p>{dialixaError(session.error)}</p><button type="button" onClick={() => session.refetch()} className="font-bold underline">Check again</button></div> : <>
          <div className="rounded-xl bg-surface-container-low p-4 text-sm space-y-1">
            <p className="font-semibold">Agent line: {session.data?.extension || "Not assigned"}</p>
            <p className="text-on-surface-variant">{session.data?.canCall ? "Calling enabled in CRM" : !session.data?.configured || !session.data?.enabled ? `${providerName} account setup is pending.` : "Ask Head or Admin to enable your agent line."}</p>
          </div>
          {isEmployee && !selectedLead ? (
            <div className="rounded-xl border border-outline-variant/40 p-4">
              <p className="text-sm font-semibold">Choose a lead to call</p>
              <Link to="/leads?view=mine" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Open my leads</Link>
            </div>
          ) : <>
            <label className="block space-y-2 text-sm font-semibold">{selectedLead ? `Customer · ${selectedLead.name}` : "Customer phone number"}
              <div className="flex items-center gap-2 rounded-xl border border-outline-variant/40 bg-surface-container-low px-4 py-3 focus-within:border-primary">
                <input aria-label="Customer phone number" type="tel" inputMode="tel" value={isEmployee || selectedLead || redialNumberSelected ? maskPhoneNumber(number) : number} readOnly={isEmployee || !!selectedLead || redialNumberSelected} disabled={call.isPending || cooldown > 0} onChange={(e) => { setNumber(e.target.value.replace(/[^0-9+]/g, "")); if (!call.isError && !call.isSuccess) requestId.current = crypto.randomUUID(); }} placeholder={isEmployee ? "Choose an assigned lead" : "Enter phone number"} className="min-w-0 flex-1 bg-transparent text-xl font-mono outline-none read-only:opacity-75" />
                {!selectedLead && !isEmployee && !redialNumberSelected && number && <button type="button" aria-label="Clear number" onClick={clearDialedNumber} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-on-surface-variant hover:bg-surface-container">×</button>}
              </div>
            </label>
            {!isEmployee && !selectedLead && !redialNumberSelected && <div className="mx-auto grid w-full max-w-[300px] grid-cols-3 gap-2" aria-label="Phone keypad">
              {(["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"] as const).map((key) => (
                <button key={key} type="button" onClick={() => appendDialpadKey(key)} disabled={call.isPending || cooldown > 0} className="h-14 rounded-2xl border border-outline-variant/40 bg-surface hover:bg-surface-container-low text-xl font-semibold shadow-sm transition-colors active:scale-[0.98] disabled:opacity-40" aria-label={`Dial ${key}`}>{key}</button>
              ))}
            </div>}
            {!isEmployee && !selectedLead && !redialNumberSelected && <div className="flex justify-center">
              <button type="button" onClick={() => setNumber((current) => current.slice(0, -1))} disabled={!number || call.isPending || cooldown > 0} className="rounded-lg px-4 py-2 text-sm font-semibold text-on-surface-variant hover:bg-surface-container disabled:opacity-40">⌫ Backspace</button>
            </div>}
          </>}
          {!isEmployee && redialNumberSelected && !selectedLead && <button type="button" disabled={call.isPending || cooldown > 0} onClick={() => {
            setNumber("");
            setRedialNumberSelected(false);
            startNewRequest();
          }} className="text-sm font-semibold text-primary underline">Enter another number</button>}
          {!useBrowserPhone && <div className="flex items-center gap-3 rounded-xl border border-outline-variant/30 bg-surface-container-low px-4 py-3">
            <span className="material-symbols-outlined text-primary" aria-hidden="true">headset_mic</span>
            <p className="text-sm text-on-surface-variant">Keep your {providerName} agent phone ready.</p>
          </div>}
          <button type="button" onClick={handleCall} disabled={!session.data?.canCall || (useBrowserPhone && !audioReady) || !number.trim() || (isEmployee && !selectedLead) || !!(leadId && !directLead.data) || callIsConnected || audioBusy || call.isPending || call.isSuccess || call.isError || cooldown > 0} className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-base font-bold text-on-primary disabled:opacity-50 disabled:cursor-not-allowed"><span className="material-symbols-outlined" aria-hidden="true">call</span>{call.isPending ? "Calling…" : "Call now"}</button>
        </>}
        {call.isSuccess && !activeCall && <div role="status" className="rounded-xl bg-emerald-500/10 p-4 text-sm text-emerald-800">{useBrowserPhone ? "Call requested. Answer in CRM when your line rings." : call.data.message}</div>}
        {call.isError && <div role="alert" className="rounded-xl bg-rose-500/10 p-4 text-sm text-rose-700">{dialixaError(call.error)}</div>}
        {(call.isSuccess || call.isError) && <button type="button" disabled={cooldown > 0 || call.isPending || callIsConnected} onClick={startNewRequest} className="text-sm font-semibold text-primary underline disabled:opacity-50">{cooldown > 0 ? `New request available in ${cooldown}s` : call.isError ? "I checked my softphone · start a new request" : "Start a new call request"}</button>}
        {notice && <p role="alert" className="text-sm text-rose-600">{notice}</p>}
        <p className="border-t border-outline-variant/20 pt-4 text-sm text-on-surface-variant">{useBrowserPhone ? "You can answer, mute and end calls in CRM while the audio line is connected." : `Call controls stay in ${providerName}. Live call status is shown above when available.`}</p>
      </section>
      <div className={call.isPending || cooldown > 0 ? "pointer-events-none opacity-60" : ""} inert={call.isPending || cooldown > 0}>
        <LeadContextCard phoneNumber={number} onSelectLeadPhone={() => { startNewRequest(); }} />
      </div>
    </div>
    <RecentCallLogsTable limit={10} onRedial={(phone, redialLeadId) => {
      if (call.isPending || cooldown > 0) return;
      if (isEmployee && !redialLeadId) { setNotice("Choose an assigned CRM lead before redialling this number."); return; }
      setActiveLead(null);
      setNumber(phone);
      setRedialNumberSelected(!redialLeadId);
      startNewRequest();
      setParams(redialLeadId ? { leadId: redialLeadId } : {}, { replace: true });
    }} />
  </div>;
};

export default Dialer;
