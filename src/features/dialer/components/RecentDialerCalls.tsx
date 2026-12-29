import { ArrowDownLeft, ArrowUpRight, History, PhoneMissed, RefreshCw } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { customerNumber, dialerApi } from "@/services/dialerApi";
import { useAuthStore } from "@/store/auth.store";
import { maskPhoneNumber } from "@/utils/maskPhoneNumber";
import { dialerKeys } from "../hooks/useCallHistory";

export function RecentDialerCalls({ enabled, disabled, onSelect }: {
  enabled: boolean; disabled: boolean; onSelect: (number: string, leadId?: string) => void;
}) {
  const userId = useAuthStore((s) => s.user?._id);
  const params = { userId, limit: 5, page: 1 };
  const calls = useQuery({ queryKey: dialerKeys.logList(params), queryFn: () => dialerApi.getCallLogs(params), enabled });
  return <section aria-label="Recent calls" className="min-h-[300px]">
    <div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-semibold text-on-surface-variant">Your recent calls</h3><button type="button" onClick={() => void calls.refetch()} disabled={calls.isFetching} aria-label="Refresh recent calls" title="Refresh recent calls" className="grid h-8 w-8 place-items-center rounded-lg text-outline hover:bg-surface-container-low hover:text-primary focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40"><RefreshCw size={14} className={calls.isFetching ? "motion-safe:animate-spin" : ""} /></button></div>
    {calls.isLoading ? <p role="status" className="py-10 text-center text-xs text-on-surface-variant">Loading recent calls…</p> : calls.isError ? <div role="alert" className="rounded-xl bg-surface-container-low p-4 text-xs leading-5 text-on-surface-variant"><p>Recent calls could not be loaded.</p><button type="button" onClick={() => void calls.refetch()} className="mt-2 font-semibold text-primary hover:underline">Try again</button></div> : !calls.data?.data.length ? <div className="flex min-h-60 flex-col items-center justify-center px-6 text-center"><div className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-surface-container-low text-outline"><History size={21} /></div><p className="text-sm font-semibold">No calls yet</p><p className="mt-1 text-xs leading-5 text-on-surface-variant">Make your first call from the keypad.<br />Your recent conversations will appear here.</p></div> : <div className="divide-y divide-outline-variant/20">{calls.data.data.map((call) => {
      const failed = ["failed", "missed", "rejected"].includes(call.callStatus);
      return <button key={call._id} type="button" disabled={disabled} onClick={() => onSelect(customerNumber(call), call.lead?._id)} aria-label={`Select recent call ${maskPhoneNumber(customerNumber(call))}`} className="group flex min-h-[64px] w-full items-center gap-3 rounded-lg px-1 text-left hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${failed ? "bg-error/5 text-error" : "bg-primary/5 text-primary"}`}>{failed ? <PhoneMissed size={16} /> : call.direction === "inbound" ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{call.lead?.name || maskPhoneNumber(customerNumber(call))}</span><span className="mt-0.5 block text-[11px] text-on-surface-variant">{call.direction === "inbound" && "Incoming · "}{failed ? "Not connected" : call.duration > 0 ? `${Math.floor(call.duration / 60)}m ${call.duration % 60}s` : "Call requested"}{call.lead?.name && ` · ${maskPhoneNumber(customerNumber(call))}`}</span></span>
        <span className="shrink-0 text-[11px] text-outline">{new Date(call.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
      </button>;
    })}</div>}
  </section>;
}
