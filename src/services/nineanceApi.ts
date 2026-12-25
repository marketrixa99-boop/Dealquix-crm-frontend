import axios from "axios";
import { apiClient } from "./apiClient";
import type { ApiEnvelope } from "./apiEnvelope";

export interface NineanceSession {
  provider: "9ance";
  configured: boolean;
  enabled: boolean;
  extension: string | null;
  canCall: boolean;
  browserPhone?: boolean;
  cooldownSeconds: number;
}
export interface NineanceAgent {
  _id: string; name: string; email: string; role: string; isActive: boolean;
  nineanceAgentMapped: boolean;
  branches: { _id: string; name: string }[];
}
export interface NineanceCallResult {
  accepted: boolean; status: "requested"; number: string;
  message: string; cooldownSeconds: number;
}
export interface LiveDialerCall {
  id: string;
  leadId?: string;
  lastFour: string;
  status: "requested" | "started" | "answered" | "ended" | "missed" | "failed" | "rejected";
  createdAt: string;
  answeredAt?: string;
  endedAt?: string;
  talkSeconds: number;
  serverTime: string;
  tracking: "confirmed" | "waiting" | "unavailable";
}

export function nineanceError(error: unknown) {
  return axios.isAxiosError<{ message?: string }>(error)
    ? error.response?.data?.message || "Could not reach the CRM. Check your connection and your agent phone before trying again."
    : error instanceof Error ? error.message : "Unable to complete this request.";
}

export const nineanceApi = {
  session: async () => (await apiClient.get<ApiEnvelope<NineanceSession>>("/dialer/session")).data.data,
  agents: async (page: number, search: string) => (await apiClient.get<{
    success: boolean; data: NineanceAgent[]; pagination: { page: number; total: number; totalPages: number };
  }>("/dialer/agents", { params: { page, search } })).data,
  browserPhone: async () => (await apiClient.get<ApiEnvelope<{
    username: string; password: string; aor: string; websocket: string;
  }>>("/dialer/browser-phone", { timeout: 10000 })).data.data,
  liveCall: async () => (await apiClient.get<ApiEnvelope<LiveDialerCall | null>>("/dialer/live-call", { timeout: 9000 })).data.data,
  call: async (input: { requestId: string; leadId?: string; number?: string }) =>
    (await apiClient.post<ApiEnvelope<NineanceCallResult>>("/dialer/click-to-call", input, { timeout: 25000 })).data.data,
};
