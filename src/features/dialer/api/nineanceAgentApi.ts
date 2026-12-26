import { apiClient } from "@/services/apiClient";

export interface NineanceCrmUser {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  branches?: Array<{ _id?: string; id?: string; name: string }>;
  agentId: string | null;
  assignmentSource: "database" | "legacy" | "unassigned";
}
export interface NineanceAgent {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  extension: string | null;
  did: string | null;
  sipUsername: string | null;
  status: string | null;
  linkedNineanceUserId: string | null;
  linkedNineanceUserName: string | null;
  linkedNineanceUserEmail: string | null;
  isActive: boolean;
  assignedToUserId: string | null;
}
export interface NineanceManagementData {
  users: NineanceCrmUser[];
  agents: NineanceAgent[];
}
export const nineanceAgentApi = {
  getManagement: async (): Promise<NineanceManagementData> => {
    const { data } = await apiClient.get<{ success: boolean; data: NineanceManagementData }>("/dialer/agents/management");
    return data.data;
  },
  sync: async () => {
    const { data } = await apiClient.post("/dialer/agents/sync");
    return data;
  },
  assign: async (userId: string, agentId: string) => {
    const { data } = await apiClient.put(`/dialer/agents/${userId}`, { agentId });
    return data;
  },
  unassign: async (userId: string) => {
    const { data } = await apiClient.delete(`/dialer/agents/${userId}`);
    return data;
  },
};
