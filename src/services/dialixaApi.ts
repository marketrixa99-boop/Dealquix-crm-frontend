import axios from "axios";
import { apiClient } from "./apiClient";
import type { ApiEnvelope } from "./apiEnvelope";

export interface DialixaSession {
  provider: "dialixa" | "9ance";
  configured: boolean;
  enabled: boolean;
  extension: string | null;
  canCall: boolean;
  browserPhone?: boolean;
  cooldownSeconds: number;
}
export interface DialixaSettings { enabled: boolean; apiBaseUrl: string; keyConfigured: boolean }
export interface DialixaAgent {
  _id: string; name: string; email: string; role: string; isActive: boolean;
  dialixaExtension?: string; dialerEnabled?: boolean;
  branches: { _id: string; name: string }[];
}
export interface SipConfigurationStatus {
  agentAssigned: boolean; configured: boolean; verified: boolean;
  username: string | null; sipUri: string | null; websocketUrl: string | null; verifiedAt: string | null;
}
export interface DialixaCallResult {
  accepted: boolean; status: "requested"; number: string;
  message: string; cooldownSeconds: number;
}
export interface BrowserCallReport {
  status: "started" | "answered" | "ended" | "missed" | "rejected" | "failed";
  direction?: "inbound" | "outbound";
  number: string; leadId?: string; talkSeconds?: number; sipCode?: number;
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

export function dialixaError(error: unknown) {
  return axios.isAxiosError<{ message?: string }>(error)
    ? error.response?.data?.message || "Could not reach the CRM. Check your connection and your agent phone before trying again."
    : error instanceof Error ? error.message : "Unable to complete this request.";
}

export const dialixaApi = {
  session: async () => (await apiClient.get<ApiEnvelope<DialixaSession>>("/dialer/session")).data.data,
  settings: async () => (await apiClient.get<ApiEnvelope<DialixaSettings>>("/dialer/settings")).data.data,
  saveSettings: async (input: { enabled: boolean; apiBaseUrl: string; apiKey?: string }) =>
    (await apiClient.put<ApiEnvelope<DialixaSettings>>("/dialer/settings", input)).data.data,
  agents: async (page: number, search: string) => (await apiClient.get<{
    success: boolean; data: DialixaAgent[]; pagination: { page: number; total: number; totalPages: number };
  }>("/dialer/agents", { params: { page, search } })).data,
  saveAgent: async (id: string, input: { extension: string | null; enabled: boolean }) =>
    (await apiClient.patch(`/dialer/agents/${id}`, input)).data,
  sipStatus: async () => (await apiClient.get<ApiEnvelope<SipConfigurationStatus>>("/dialer/sip-configuration", { timeout: 10000 })).data.data,
  saveSipConfiguration: async (input: { username: string; password: string; uri: string; websocketUrl: string }) =>
    (await apiClient.put<ApiEnvelope<SipConfigurationStatus>>("/dialer/sip-configuration", input, { timeout: 15000 })).data.data,
  verifySipConfiguration: async () =>
    (await apiClient.post<ApiEnvelope<SipConfigurationStatus>>("/dialer/sip-configuration/verify", {}, { timeout: 10000 })).data.data,
  deleteSipConfiguration: async () => (await apiClient.delete("/dialer/sip-configuration")).data,
  browserPhone: async () => (await apiClient.get<ApiEnvelope<{
    username: string; password: string; aor: string; websocket: string; iceServers?: RTCIceServer[]; source?: "provider" | "stored";
  }>>("/dialer/browser-phone", { timeout: 25000 })).data.data,
  employeeBrowserPhone: async (input: { email: string; password: string }) =>
    (await apiClient.post<ApiEnvelope<{
      username: string; password: string; aor: string; websocket: string; iceServers?: RTCIceServer[]; source?: "provider" | "stored";
    }>>("/dialer/employee-browser-phone", input, { timeout: 30000 })).data.data,
  liveCall: async () => (await apiClient.get<ApiEnvelope<LiveDialerCall | null>>("/dialer/live-call", { timeout: 9000 })).data.data,
  /** Tells 9ance this agent can take incoming calls. */
  agentReady: async () => { await apiClient.post("/dialer/agent-ready", {}, { timeout: 15000 }); },
  saveBrowserCall: async (requestId: string, input: BrowserCallReport) => {
    await apiClient.put(`/dialer/browser-calls/${requestId}`, input, { timeout: 15000 });
  },
  call: async (input: { requestId: string; leadId?: string; number?: string }) =>
    (await apiClient.post<ApiEnvelope<DialixaCallResult>>("/dialer/click-to-call", input, { timeout: 25000 })).data.data,
};
