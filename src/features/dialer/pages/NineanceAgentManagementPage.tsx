import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Activity, Link2, RefreshCw, Search, ShieldCheck, Unlink } from "lucide-react";
import { nineanceAgentApi, type NineanceAgent } from "../api/nineanceAgentApi";

const roleLabel = (role: string) => role.charAt(0).toUpperCase() + role.slice(1);

export default function NineanceAgentManagementPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [selectedAgents, setSelectedAgents] = useState<Record<string, string>>({});
  const management = useQuery({
    queryKey: ["nineance-agent-management"],
    queryFn: nineanceAgentApi.getManagement,
    retry: 1,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["nineance-agent-management"] });
  const syncMutation = useMutation({
    mutationFn: nineanceAgentApi.sync,
    onSuccess: () => { toast.success("9ance agents synced."); refresh(); },
    onError: (error: any) => toast.error(error?.response?.data?.message || "Could not sync 9ance agents."),
  });
  const assignMutation = useMutation({
    mutationFn: ({ userId, agentId }: { userId: string; agentId: string }) => nineanceAgentApi.assign(userId, agentId),
    onSuccess: () => { toast.success("Agent assigned successfully."); setSelectedAgents({}); refresh(); },
    onError: (error: any) => toast.error(error?.response?.data?.message || "Could not assign this agent."),
  });
  const unassignMutation = useMutation({
    mutationFn: nineanceAgentApi.unassign,
    onSuccess: () => { toast.success("Agent unassigned."); refresh(); },
    onError: (error: any) => toast.error(error?.response?.data?.message || "Could not unassign this agent."),
  });

  const users = useMemo(() => (management.data?.users || []).filter((user) =>
    [user.name, user.email, user.role].join(" ").toLowerCase().includes(search.toLowerCase())
  ), [management.data?.users, search]);
  const assignedAgentIds = new Set((management.data?.agents || []).filter((agent) => agent.assignedToUserId).map((agent) => agent.id));
  const availableAgents = (management.data?.agents || []).filter((agent) => agent.isActive);

  const getAgent = (agentId: string | null): NineanceAgent | undefined =>
    management.data?.agents.find((agent) => agent.id === agentId);

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-primary"><ShieldCheck size={16}/> Telephony administration</div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">9ance Agent Management</h1>
          <p className="mt-1 text-sm text-slate-500">Connect 9ance calling agents with Dealquix employees.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => refresh()} disabled={management.isFetching} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={16} className={management.isFetching ? "animate-spin" : ""}/> Refresh</button>
          <button onClick={() => syncMutation.mutate()} disabled={syncMutation.isPending} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"><Activity size={16}/> {syncMutation.isPending ? "Syncing..." : "Sync 9ance agents"}</button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="CRM employees" value={management.data?.users.length ?? "—"}/>
        <Stat label="9ance agents" value={management.data?.agents.length ?? "—"}/>
        <Stat label="Active agents" value={management.data?.agents.filter((agent) => agent.isActive).length ?? "—"}/>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="font-semibold text-slate-900">Employee assignments</h2><p className="text-sm text-slate-500">Each 9ance agent can be linked to a CRM employee.</p></div>
          <div className="relative w-full sm:max-w-xs"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search employees..." className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"/></div>
        </div>

        {management.isLoading ? <div className="p-10 text-center text-sm text-slate-500">Loading employees and 9ance agents...</div> :
          management.isError ? <div className="p-8 text-center"><p className="font-medium text-rose-600">Could not load agent management.</p><p className="mt-1 text-sm text-slate-500">Check your access permissions and Render API configuration, then refresh.</p><button onClick={() => management.refetch()} className="mt-3 rounded-lg border px-4 py-2 text-sm">Try again</button></div> :
          <div className="divide-y divide-slate-100">
            {users.map((user) => {
              const assigned = getAgent(user.agentId);
              const chosen = selectedAgents[user.id] || "";
              const currentSource = user.assignmentSource;
              return <div key={user.id} className="grid gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,1fr)_auto] lg:items-center">
                <div className="min-w-0"><p className="truncate font-semibold text-slate-900">{user.name}</p><p className="truncate text-sm text-slate-500">{user.email}</p><div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-500"><span>{roleLabel(user.role)}</span><span>·</span><span className={user.isActive ? "text-emerald-600" : "text-rose-600"}>{user.isActive ? "Active employee" : "Inactive employee"}</span></div></div>
                <div className="min-w-0">
                  {assigned ? <div className="rounded-lg bg-emerald-50 px-3 py-2"><div className="flex items-center gap-2 text-sm font-semibold text-emerald-800"><Link2 size={15}/>{assigned.name}</div><p className="mt-0.5 text-xs text-emerald-700">{[assigned.extension && `Ext. ${assigned.extension}`, assigned.phone, assigned.did].filter(Boolean).join(" · ") || assigned.email || "Agent linked"}</p><p className="mt-0.5 text-[11px] text-emerald-700">Mapping: {currentSource === "legacy" ? "Legacy configuration" : "Dealquix database"}</p></div> :
                    <div className="flex flex-col gap-2 sm:flex-row"><select value={chosen} onChange={(event) => setSelectedAgents((previous) => ({ ...previous, [user.id]: event.target.value }))} disabled={!user.isActive} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-50"><option value="">Select available 9ance agent</option>{availableAgents.filter((agent) => !assignedAgentIds.has(agent.id)).map((agent) => <option key={agent.id} value={agent.id}>{agent.name}{agent.extension ? ` · Ext. ${agent.extension}` : ""}</option>)}</select><button onClick={() => chosen && assignMutation.mutate({ userId: user.id, agentId: chosen })} disabled={!chosen || !user.isActive || assignMutation.isPending} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Assign</button></div>}
                </div>
                <div className="flex justify-start lg:justify-end">{assigned && currentSource === "database" ? <button onClick={() => { if (window.confirm(`Unassign ${assigned.name} from ${user.name}?`)) unassignMutation.mutate(user.id); }} disabled={unassignMutation.isPending} className="inline-flex items-center gap-2 rounded-lg border border-rose-200 px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"><Unlink size={15}/> Unassign</button> : assigned ? <span className="text-xs text-slate-400">Legacy mapping — migrate before editing</span> : <span className="text-xs text-slate-400">No agent assigned</span>}</div>
              </div>;
            })}
            {users.length === 0 && <div className="p-8 text-center text-sm text-slate-500">No matching employees found.</div>}
          </div>}
      </section>
      <p className="text-xs text-slate-500">Agent credentials such as SIP passwords are never displayed. Sync and assignment actions communicate with 9ance and should be used only by authorised administrators.</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold text-slate-900">{value}</p></div>;
}
