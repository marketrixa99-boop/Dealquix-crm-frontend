import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { apiClient } from "@/services/apiClient";

type ManagedUser = {
  id: string; name: string; email: string; role: string; isActive: boolean;
  agentId: string | null; assignmentSource: "database" | "legacy" | "unassigned";
  branches: Array<{ _id: string; name: string }>;
};
type NineanceAgent = {
  id: string; name: string; email: string | null; phone: string | null; extension: string | null;
  did: string | null; sipUsername: string | null; status: string | null;
  linkedNineanceUserId: string | null; linkedNineanceUserName: string | null;
  linkedNineanceUserEmail: string | null; isActive: boolean; assignedToUserId: string | null;
};
type ManagementResponse = { success: boolean; data: { users: ManagedUser[]; agents: NineanceAgent[] } };

const queryKey = ["nineance-agent-management"];

export default function AgentManagementPage() {
  const queryClient = useQueryClient();
  const [selectedAgents, setSelectedAgents] = useState<Record<string, string>>({});
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey,
    queryFn: async () => (await apiClient.get<ManagementResponse>("/dialer/agents/management")).data.data,
  });
  const sync = useMutation({
    mutationFn: async () => apiClient.post("/dialer/agents/sync"),
    onSuccess: async () => {
      toast.success("9ance agents synced successfully");
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: () => toast.error("Could not sync agents from 9ance. Please check the connection."),
  });
  const assign = useMutation({
    mutationFn: async ({ userId, agentId }: { userId: string; agentId: string }) =>
      apiClient.put(`/dialer/agents/${userId}`, { agentId }),
    onSuccess: async () => { toast.success("9ance agent assigned"); await queryClient.invalidateQueries({ queryKey }); },
    onError: () => toast.error("Could not assign this 9ance agent. Please refresh and try again."),
  });
  const unassign = useMutation({
    mutationFn: async (userId: string) => apiClient.delete(`/dialer/agents/${userId}`),
    onSuccess: async () => { toast.success("9ance agent unassigned"); await queryClient.invalidateQueries({ queryKey }); },
    onError: () => toast.error("Could not unassign this agent."),
  });

  const activeAgents = useMemo(() => data?.agents.filter((agent) => agent.isActive) ?? [], [data]);
  const assignedCount = data?.users.filter((user) => !!user.agentId).length ?? 0;
  const activeUserCount = data?.users.filter((user) => user.isActive).length ?? 0;

  const getSelection = (user: ManagedUser) => selectedAgents[user.id] ?? user.agentId ?? "";

  return (
    <div className="min-h-screen bg-surface p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-primary font-bold text-xs tracking-wider uppercase mb-1">
            <span className="h-0.5 w-4 bg-primary rounded-full" /><span>Telephony Settings</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-on-surface">9ance Agent Management</h1>
          <p className="mt-1 text-sm text-on-surface-variant">Assign one 9ance calling agent to each CRM account. Existing legacy assignments are preserved.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => sync.mutate()} disabled={sync.isPending} className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary disabled:opacity-50">
            {sync.isPending ? "Syncing from 9ance..." : "Sync agents from 9ance"}
          </button>
          <button onClick={() => refetch()} disabled={isFetching || sync.isPending} className="rounded-xl border border-outline-variant px-4 py-2 text-sm font-semibold hover:bg-surface-container disabled:opacity-50">
            {isFetching ? "Refreshing..." : "Refresh list"}
          </button>
        </div>
      </div>

      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-4"><p className="text-xs text-on-surface-variant">CRM accounts</p><p className="mt-1 text-2xl font-bold text-on-surface">{data.users.length}</p></div>
          <div className="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-4"><p className="text-xs text-on-surface-variant">Active CRM accounts</p><p className="mt-1 text-2xl font-bold text-on-surface">{activeUserCount}</p></div>
          <div className="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-4"><p className="text-xs text-on-surface-variant">Accounts with agent mapping</p><p className="mt-1 text-2xl font-bold text-on-surface">{assignedCount}</p></div>
        </div>
      )}

      <div className="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest shadow-sm overflow-hidden">
        {isLoading ? <div className="p-12 text-center text-sm text-on-surface-variant">Loading CRM users and 9ance agents...</div>
          : isError ? <div className="p-12 text-center"><p className="text-sm text-error">Unable to load 9ance agents. Check the 9ance connection and try again.</p><button onClick={() => refetch()} className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary">Try again</button></div>
          : !data?.users.length ? <div className="p-12 text-center text-sm text-on-surface-variant">No CRM users found.</div>
          : <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead className="bg-surface-container text-xs uppercase tracking-wide text-on-surface-variant"><tr><th className="px-5 py-3">CRM user</th><th className="px-5 py-3">Role / Branch</th><th className="px-5 py-3">9ance agent / DID</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-outline-variant/40">
              {data.users.map((user) => {
                const selected = getSelection(user);
                const options = activeAgents.filter((agent) => !agent.assignedToUserId || agent.assignedToUserId === user.id || agent.id === user.agentId);
                const changed = selected !== (user.agentId ?? "");
                return <tr key={user.id} className="hover:bg-surface-container-low/60">
                  <td className="px-5 py-4"><p className="font-semibold text-on-surface">{user.name}</p><p className="text-xs text-on-surface-variant">{user.email}</p></td>
                  <td className="px-5 py-4"><p className="capitalize text-on-surface">{user.role}</p><p className="text-xs text-on-surface-variant">{user.branches?.map((branch) => branch.name).join(", ") || "No branch"}</p></td>
                  <td className="px-5 py-4 min-w-64">
                    <select value={selected} onChange={(event) => setSelectedAgents((prev) => ({ ...prev, [user.id]: event.target.value }))} disabled={!user.isActive || assign.isPending || unassign.isPending} className="w-full rounded-lg border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface disabled:opacity-50">
                      <option value="">No agent assigned</option>
                      {options.map((agent) => <option key={agent.id} value={agent.id}>{agent.name} · DID: {agent.did || "Not set"}{agent.id === user.agentId && user.assignmentSource === "legacy" ? " (existing)" : ""}</option>)}
                    </select>
                    {user.assignmentSource === "legacy" && <p className="mt-1 text-xs text-amber-700">Existing configuration mapping — save to move it into the database.</p>}
                    {user.assignmentSource === "database" && <p className="mt-1 text-xs text-emerald-700">Database managed</p>}
                  </td>
                  <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${user.isActive ? "bg-emerald-50 text-emerald-700" : "bg-surface-container text-on-surface-variant"}`}>{user.isActive ? "Active" : "Inactive"}</span></td>
                  <td className="px-5 py-4 text-right whitespace-nowrap">
                    <button disabled={!user.isActive || !selected || (!changed && user.assignmentSource !== "legacy") || assign.isPending} onClick={() => assign.mutate({ userId: user.id, agentId: selected })} className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-on-primary disabled:opacity-40">Save</button>
                    {user.assignmentSource === "database" && <button disabled={unassign.isPending} onClick={() => unassign.mutate(user.id)} className="ml-2 rounded-lg border border-outline-variant px-3 py-2 text-xs font-semibold text-on-surface hover:bg-surface-container disabled:opacity-40">Unassign</button>}
                  </td>
                </tr>;
              })}
            </tbody>
          </table></div>}
      </div>
      <div className="rounded-xl border border-outline-variant/40 bg-surface-container-low p-4">
        <h2 className="text-sm font-bold text-on-surface">Synced 9ance agents</h2>
        <p className="mt-1 text-xs text-on-surface-variant">Use “Sync agents from 9ance” to pull the latest dashboard records. DID and extension are shown to help identify the correct calling line.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {data?.agents.map((agent) => (
            <div key={agent.id} className="rounded-lg border border-outline-variant/40 bg-surface-container-lowest p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-on-surface">{agent.name}</p>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${agent.isActive ? "bg-emerald-50 text-emerald-700" : "bg-surface-container text-on-surface-variant"}`}>{agent.isActive ? "Active" : "Inactive"}</span>
              </div>
              <p className="mt-1 text-xs text-on-surface-variant">DID: {agent.did || "Not set"} · Extension: {agent.extension || "—"}</p>
              <p className="text-xs text-on-surface-variant">Phone: {agent.phone || "—"} · SIP: {agent.sipUsername || "—"}</p>
              <p className="text-xs text-on-surface-variant">Linked 9ance user: {agent.linkedNineanceUserName || agent.linkedNineanceUserEmail || "Not linked"}</p>
              <p className="mt-1 break-all text-[10px] text-on-surface-variant">Agent UUID: {agent.id}</p>
            </div>
          ))}
        </div>
      </div>
      <p className="text-xs text-on-surface-variant">Only active 9ance agents that are not assigned to another CRM user can be selected. Inactive CRM users cannot receive new assignments. Agent credentials are never displayed here.</p>
    </div>
  );
}
