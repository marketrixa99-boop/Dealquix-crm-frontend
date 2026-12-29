import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserPhone } from "@/features/dialer/components/BrowserPhone";
import { PhoneWorkspace } from "@/features/dialer/components/PhoneWorkspace";
import TeamChat from "@/features/teamChat/TeamChat";
import CommunicationsHub from "@/features/teamChat/CommunicationsHub";
import { dialixaApi } from "@/services/dialixaApi";
import { apiClient } from "@/services/apiClient";
import { useAuthStore } from "@/store/auth.store";
import { useCallStore } from "@/store/call.store";
import { useCommunicationsStore } from "@/store/communications.store";

const sip = vi.hoisted(() => ({ phones: [] as any[], registerError: null as Error | null, register: true }));
vi.mock("sip.js", () => ({ Web: { SimpleUser: class {
  delegate: any;
  session: object | undefined;
  muted = false;
  track = { enabled: true, stop: vi.fn() };
  localMediaStream = { getTracks: () => [this.track] };
  connect = vi.fn(async () => {});
  disconnect = vi.fn(async () => {});
  register = vi.fn(async () => {
    if (sip.registerError) throw sip.registerError;
    if (sip.register) this.delegate.onRegistered();
  });
  call = vi.fn(async (_target: string, _options: any, _invite: any) => { this.session = {}; });
  sendDTMF = vi.fn(async () => {});
  answer = vi.fn(async () => { this.delegate.onCallAnswered(); });
  hangup = vi.fn(async () => { this.session = undefined; this.delegate.onCallHangup(); });
  decline = vi.fn(async () => { this.session = undefined; this.delegate.onCallHangup(); });
  mute = vi.fn(() => { this.muted = true; this.track.enabled = false; });
  unmute = vi.fn(() => { this.muted = false; this.track.enabled = true; });
  isMuted = () => this.muted;
  constructor(public websocket: string, public options: any) { this.delegate = options.delegate; sip.phones.push(this); }
} } }));

const owner = "507f1f77bcf86cd799439011", branch = "507f1f77bcf86cd799439012";
const settings = { username: "test-agent", password: "test-only", aor: "sip:test-agent@example.test", websocket: "wss://sip.example.test/ws", iceServers: [{ urls: "stun:stun.example.test" }], source: "provider" as const };
const deferred = <T,>() => { let resolve!: (v: T) => void, reject!: (e: Error) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
let query: QueryClient;
let permissionTrack: { stop: ReturnType<typeof vi.fn> };
let getUserMedia: ReturnType<typeof vi.fn>;
function mount(content = <BrowserPhone ownerId={owner} onDialerPage embedded compact />, strict = false) {
  const tree = <QueryClientProvider client={query}><MemoryRouter>{content}</MemoryRouter></QueryClientProvider>;
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}
async function ready() { await screen.findByText("Browser audio ready"); return sip.phones.at(-1); }
function incoming(phone: any) { act(() => { phone.session = { id: crypto.randomUUID() }; phone.delegate.onCallReceived(); }); }
async function connected(phone: any) {
  incoming(phone);
  fireEvent.click(screen.getByRole("button", { name: "Answer", exact: true }));
  await screen.findByRole("button", { name: "Mute", exact: true });
}
beforeEach(() => {
  sip.phones.length = 0; sip.register = true; sip.registerError = null;
  query = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: Infinity }, mutations: { retry: false } } });
  query.setQueryData(["permissions"], { employee: ["call:initiate", "call_log:view"] });
  useAuthStore.setState({ user: { _id: owner, name: "Test agent", email: "test@example.test", role: "employee", branches: [branch], createdAt: "", updatedAt: "" }, accessToken: "test-only" });
  useCallStore.setState({ browserPhone: null, activeLead: null, dialFromBrowser: null });
  useCommunicationsStore.setState({ panel: null, lastPanel: "dialer" });
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  permissionTrack = { stop: vi.fn() };
  getUserMedia = vi.fn(async () => ({ getTracks: () => [permissionTrack] }));
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
  vi.stubGlobal("RTCPeerConnection", class {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(dialixaApi, "browserPhone").mockResolvedValue(settings);
  vi.spyOn(dialixaApi, "verifySipConfiguration").mockResolvedValue({} as any);
  vi.spyOn(dialixaApi, "session").mockResolvedValue({ provider: "9ance", configured: true, enabled: true, extension: "Assigned", canCall: true, browserPhone: true, cooldownSeconds: 0 });
  vi.spyOn(dialixaApi, "agentReady").mockResolvedValue();
  vi.spyOn(dialixaApi, "saveBrowserCall").mockResolvedValue();
  vi.spyOn(dialixaApi, "liveCall").mockResolvedValue(null);
  vi.spyOn(dialixaApi, "call").mockResolvedValue({ accepted: true, status: "requested", number: "9876543210", message: "Call requested", cooldownSeconds: 0 });
  // No test may use an actual server or customer phone.
  vi.spyOn(apiClient, "get").mockImplementation(async (url) => {
    if (url === "/team-chat/branches") return { data: { data: [{ _id: branch, name: "Test branch" }] } } as any;
    if (String(url).includes("/messages")) return { data: { data: { rows: [], nextBefore: null } } } as any;
    if (url === "/dialer/logs") return { data: { success: true, data: [] } } as any;
    throw new Error(`Unexpected API read: ${url}`);
  });
  vi.spyOn(apiClient, "post").mockRejectedValue(new Error("Unexpected API write"));
});
afterEach(async () => {
  cleanup(); query.clear(); vi.useRealTimers();
  // Finished calls are saved just after hangup; let that happen before the next test.
  await new Promise((resolve) => setTimeout(resolve, 5));
  vi.unstubAllGlobals();
});

describe("9ance browser call controls", () => {
  it("registers under StrictMode and passes provider ICE settings without requiring manual SIP verification", async () => {
    mount(undefined, true);
    const phone = await ready();
    expect(sip.phones).toHaveLength(1);
    expect(phone.register).toHaveBeenCalledOnce();
    expect(phone.options.userAgentOptions.sessionDescriptionHandlerFactoryOptions.peerConnectionConfiguration.iceServers).toEqual(settings.iceServers);
    expect(permissionTrack.stop).toHaveBeenCalled();
    expect(dialixaApi.verifySipConfiguration).not.toHaveBeenCalled();
    expect(useCallStore.getState().browserPhone).toEqual({ ownerId: owner, ready: true, busy: false });
  });
  it("falls back to 9ance's STUN server when the line has no ICE servers", async () => {
    vi.mocked(dialixaApi.browserPhone).mockResolvedValue({ ...settings, iceServers: [] });
    mount(); const phone = await ready();
    expect(phone.options.userAgentOptions.sessionDescriptionHandlerFactoryOptions.peerConnectionConfiguration.iceServers).toEqual([{ urls: "stun:stun.l.google.com:19302" }]);
  });
  it("answers once, mutes and unmutes the microphone, and ends only after SIP confirmation", async () => {
    mount(); const phone = await ready(); await connected(phone);
    expect(phone.answer).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Mute", exact: true }));
    expect(phone.track.enabled).toBe(false);
    expect(screen.getByRole("button", { name: "Unmute" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Unmute" }));
    expect(phone.track.enabled).toBe(true);
    const pending = deferred<void>(); phone.hangup.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "End", exact: true }));
    expect(screen.getByRole("button", { name: "Ending…" }).hasAttribute("disabled")).toBe(true);
    expect(useCallStore.getState().browserPhone?.busy).toBe(true);
    await act(async () => { phone.delegate.onCallHangup(); pending.resolve(); });
    expect(useCallStore.getState().browserPhone?.busy).toBe(false);
    expect(screen.getByText("Call ended.")).toBeTruthy();
    expect(phone.hangup).toHaveBeenCalledOnce();
  });
  it("declines an unanswered incoming call", async () => {
    mount(); const phone = await ready(); incoming(phone);
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    await screen.findByText("Call ended.");
    expect(phone.decline).toHaveBeenCalledOnce(); expect(phone.hangup).not.toHaveBeenCalled();
  });
  it("preserves the active call during registration renewal", async () => {
    mount(); const phone = await ready(); await connected(phone);
    act(() => phone.delegate.onRegistered());
    expect(screen.getByRole("button", { name: "Mute", exact: true })).toBeTruthy();
    expect(useCallStore.getState().browserPhone?.busy).toBe(true);
  });
  it("reports mute failures without falsely changing the button or microphone", async () => {
    mount(); const phone = await ready(); await connected(phone);
    phone.mute.mockImplementationOnce(() => { throw new Error("track failure"); });
    fireEvent.click(screen.getByRole("button", { name: "Mute", exact: true }));
    expect(screen.getByRole("alert").textContent).toContain("Could not change microphone mute");
    expect(phone.track.enabled).toBe(true);
    expect(screen.getByRole("button", { name: "Mute", exact: true }).getAttribute("aria-pressed")).toBe("false");
  });
  it("recovers from answer and end failures without pretending the call ended", async () => {
    mount(); const phone = await ready(); incoming(phone);
    phone.answer.mockRejectedValueOnce(new Error("permission denied"));
    fireEvent.click(screen.getByRole("button", { name: "Answer", exact: true }));
    await screen.findByText(/Could not answer the call/);
    fireEvent.click(screen.getByRole("button", { name: "Answer", exact: true }));
    await screen.findByRole("button", { name: "Mute", exact: true });
    phone.hangup.mockRejectedValueOnce(new Error("connection failure"));
    fireEvent.click(screen.getByRole("button", { name: "End", exact: true }));
    await screen.findByText("Could not end the call. Check your connection and try again.");
    expect(useCallStore.getState().browserPhone?.busy).toBe(true);
    expect(screen.getByRole("button", { name: "End", exact: true }).hasAttribute("disabled")).toBe(false);
  });
  it("ignores a delayed answer rejection after the remote party has hung up", async () => {
    mount(); const phone = await ready(); incoming(phone);
    const pending = deferred<void>(); phone.answer.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Answer", exact: true }));
    await act(async () => { phone.delegate.onCallHangup(); pending.reject(new Error("late failure")); });
    expect(screen.queryByText(/Could not answer the call/)).toBeNull();
    expect(useCallStore.getState().browserPhone?.busy).toBe(false);
  });
  it("offers a user gesture when the browser blocks audio playback", async () => {
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error("autoplay blocked"));
    mount(); const phone = await ready(); await connected(phone);
    fireEvent.click(await screen.findByRole("button", { name: "Play call audio" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Play call audio" })).toBeNull());
  });
  it("stops microphone tracks on transport loss and ignores events from the old client", async () => {
    mount(); const phone = await ready(); await connected(phone);
    act(() => phone.delegate.onServerDisconnect());
    expect(phone.track.stop).toHaveBeenCalledOnce();
    expect(useCallStore.getState().browserPhone?.ready).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Connect audio" }));
    const next = await ready(); expect(next).not.toBe(phone);
    act(() => phone.delegate.onCallReceived());
    expect(useCallStore.getState().browserPhone?.busy).toBe(false);
  });
  it("reports denied microphone access without creating a SIP client", async () => {
    getUserMedia.mockRejectedValueOnce(new Error("permission denied"));
    mount(); await screen.findByText(/Allow microphone access/);
    expect(sip.phones).toHaveLength(0); expect(dialixaApi.browserPhone).not.toHaveBeenCalled();
  });
  it("reports rejected registration and allows a controlled reconnect", async () => {
    sip.registerError = new Error("registration rejected");
    mount(); await screen.findByText(/9ance did not complete audio registration/);
    expect(useCallStore.getState().browserPhone?.ready).toBe(false);
    sip.registerError = null;
    fireEvent.click(screen.getByRole("button", { name: "Connect audio" }));
    await ready(); expect(sip.phones).toHaveLength(2);
  });
  it("cancels a pending configuration fetch on unmount and never creates a stale SIP client", async () => {
    const pending = deferred<typeof settings>(); vi.mocked(dialixaApi.browserPhone).mockReturnValue(pending.promise);
    const view = mount();
    await waitFor(() => expect(dialixaApi.browserPhone).toHaveBeenCalledOnce());
    view.unmount(); await act(async () => pending.resolve(settings));
    expect(sip.phones).toHaveLength(0); expect(useCallStore.getState().browserPhone).toBeNull();
  });
  it("times out an unconfirmed registration instead of enabling calls", async () => {
    vi.useFakeTimers(); sip.register = false;
    mount(); await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
    expect(screen.getByText(/did not confirm audio registration/)).toBeTruthy();
    expect(useCallStore.getState().browserPhone?.ready).toBe(false);
  });
});

describe("incoming calls", () => {
  const micPermission = (state: string) => Object.defineProperty(navigator, "permissions", { configurable: true, value: { query: vi.fn(async () => ({ state })) } });
  afterEach(() => { Reflect.deleteProperty(navigator, "permissions"); });
  const closedDialer = <BrowserPhone ownerId={owner} onDialerPage={false} embedded compact />;
  it("goes online with the dialer closed when the microphone is already allowed", async () => {
    micPermission("granted"); mount(closedDialer); await ready();
    expect(sip.phones).toHaveLength(1);
  });
  it("never asks for the microphone in the background", async () => {
    micPermission("prompt"); mount(closedDialer);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
    expect(getUserMedia).not.toHaveBeenCalled(); expect(sip.phones).toHaveLength(0);
  });
  it("marks the agent ready once per connection, not on registration renewal", async () => {
    mount(); const phone = await ready();
    act(() => phone.delegate.onRegistered());
    expect(dialixaApi.agentReady).toHaveBeenCalledOnce();
  });
  it("warns when 9ance does not accept the ready status", async () => {
    vi.mocked(dialixaApi.agentReady).mockRejectedValue(new Error("rejected"));
    mount(); await ready();
    await screen.findByText(/may not send you incoming calls/);
    expect(useCallStore.getState().browserPhone?.ready).toBe(true);
  });
  it("rings with the caller's masked number until answered, and reports a missed call", async () => {
    const close = vi.fn(async () => {}), started = vi.fn();
    const param = { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), value: 0 };
    vi.stubGlobal("AudioContext", class {
      state = "running"; currentTime = 0; destination = {}; close = close; resume = async () => {};
      constructor() { started(); }
      createGain = () => ({ connect: vi.fn(), gain: param });
      createOscillator = () => ({ connect: vi.fn(), start: vi.fn(), stop: vi.fn(), frequency: { value: 0 } });
    });
    mount(); const phone = await ready();
    const ring = () => act(() => { phone.session = { remoteIdentity: { uri: { user: "919876543210" } } }; phone.delegate.onCallReceived(); });
    ring();
    expect(screen.getByText("Incoming call · •••• 3210")).toBeTruthy();
    expect(started).toHaveBeenCalledOnce(); expect(close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Answer", exact: true }));
    await screen.findByRole("button", { name: "Mute", exact: true });
    expect(close).toHaveBeenCalledOnce();
    act(() => phone.delegate.onCallHangup());
    ring(); act(() => phone.delegate.onCallHangup());
    expect(screen.getByText("Missed incoming call.")).toBeTruthy();
    expect(close).toHaveBeenCalledTimes(2);
  });
  const ringFrom = (phone: any, user = "919876543210") => act(() => { phone.session = { delegate: { onInfo: "kept" }, remoteIdentity: { uri: { user } } }; phone.delegate.onCallReceived(); });
  const reports = () => vi.mocked(dialixaApi.saveBrowserCall).mock.calls.map(([, body]) => body);
  it("saves answered, missed and declined incoming calls", async () => {
    mount(); const phone = await ready();
    ringFrom(phone);
    expect(reports()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Answer", exact: true }));
    await screen.findByRole("button", { name: "Mute", exact: true });
    act(() => phone.delegate.onCallHangup());
    await waitFor(() => expect(reports()).toHaveLength(2));
    expect(reports()[1]).toMatchObject({ direction: "inbound", number: "919876543210", status: "ended" });
    ringFrom(phone); act(() => phone.delegate.onCallHangup());
    await waitFor(() => expect(reports().at(-1)).toMatchObject({ direction: "inbound", status: "missed" }));
    ringFrom(phone); fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(reports().at(-1)).toMatchObject({ direction: "inbound", status: "rejected" }));
    expect(reports()).toHaveLength(4);
  });
  it("does not count a call that a teammate answered as missed", async () => {
    mount(); const phone = await ready(); ringFrom(phone);
    expect(phone.session.delegate.onInfo).toBe("kept");
    act(() => {
      phone.session.delegate.onCancel({ request: { getHeader: () => 'SIP;cause=200;text="Call completed elsewhere"' } });
      phone.delegate.onCallHangup();
    });
    expect(screen.getByText("Answered on another line.")).toBeTruthy();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
    expect(reports()).toHaveLength(0);
  });
  it("sends keypad tones during a call, falling back to SIP INFO", async () => {
    mount(); const phone = await ready(); await connected(phone);
    const sendDtmf = vi.fn(() => true);
    phone.session = { sessionDescriptionHandler: { sendDtmf } };
    fireEvent.click(screen.getByRole("button", { name: "Keys" }));
    fireEvent.click(screen.getByRole("button", { name: "Send 1" }));
    expect(sendDtmf).toHaveBeenCalledWith("1"); expect(phone.sendDTMF).not.toHaveBeenCalled();
    sendDtmf.mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Send #" }));
    expect(phone.sendDTMF).toHaveBeenCalledWith("#");
    expect(screen.getByLabelText("Keys sent").textContent).toBe("1#");
    act(() => phone.delegate.onCallHangup());
    expect(screen.queryByRole("group", { name: "In-call keypad" })).toBeNull();
  });
  it("reconnects by itself after the connection drops, and keeps trying", async () => {
    mount(); const phone = await ready();
    vi.useFakeTimers();
    act(() => phone.delegate.onServerDisconnect());
    sip.registerError = new Error("still offline");
    await act(async () => { await vi.advanceTimersByTimeAsync(3_100); });
    expect(sip.phones).toHaveLength(2);
    expect(useCallStore.getState().browserPhone?.ready).toBe(false);
    sip.registerError = null;
    await act(async () => { await vi.advanceTimersByTimeAsync(10_100); });
    expect(sip.phones).toHaveLength(3);
    expect(useCallStore.getState().browserPhone?.ready).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(300_000); });
    expect(sip.phones).toHaveLength(3);
  });
});

describe("direct browser calls", () => {
  const dial = () => act(() => useCallStore.getState().dialFromBrowser!("9876543210"));
  it("cancels a call that is still ringing", async () => {
    mount(); const phone = await ready(); dial();
    expect(screen.getByText("Calling customer…")).toBeTruthy();
    expect(useCallStore.getState().browserPhone?.busy).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "End", exact: true }));
    await screen.findByText("Call ended.");
    expect(phone.hangup).toHaveBeenCalledOnce();
    expect(useCallStore.getState().browserPhone).toEqual({ ownerId: owner, ready: true, busy: false });
  });
  it("shows why 9ance rejected the call and allows another", async () => {
    mount(); const phone = await ready(); dial();
    act(() => {
      phone.delegate.onCallHangup();
      phone.call.mock.calls[0][2].requestDelegate.onReject({ message: { statusCode: 486, reasonPhrase: "Busy Here" } });
    });
    expect(screen.getByRole("alert").textContent).toBe("The customer is busy. (SIP 486 Busy Here)");
    dial();
    expect(phone.call).toHaveBeenCalledTimes(2);
  });
  const saved = () => vi.mocked(dialixaApi.saveBrowserCall).mock.calls;
  it("saves an answered call with its lead and talk time under one ID", async () => {
    mount(); const phone = await ready();
    act(() => useCallStore.getState().dialFromBrowser!("9876543210", "lead-1"));
    act(() => phone.delegate.onCallAnswered());
    const now = Date.now(); vi.spyOn(Date, "now").mockReturnValue(now + 42_000);
    await act(async () => { phone.delegate.onCallHangup(); await new Promise((resolve) => setTimeout(resolve, 5)); });
    vi.mocked(Date.now).mockRestore();
    await waitFor(() => expect(saved()).toHaveLength(3));
    expect(saved().map(([, body]) => body.status)).toEqual(["started", "answered", "ended"]);
    expect(saved()[2][1]).toMatchObject({ number: "9876543210", leadId: "lead-1" });
    expect([42, 43]).toContain(saved()[2][1].talkSeconds);
    expect(new Set(saved().map(([id]) => id)).size).toBe(1);
  });
  it("saves busy, unanswered, unsent and disconnected calls with the right outcome", async () => {
    mount(); const phone = await ready();
    const last = () => saved().at(-1)![1];
    dial();
    act(() => { phone.delegate.onCallHangup(); phone.call.mock.calls[0][2].requestDelegate.onReject({ message: { statusCode: 486 } }); });
    expect(last()).toMatchObject({ status: "rejected", sipCode: 486 });
    dial(); act(() => phone.delegate.onCallHangup());
    await waitFor(() => expect(last().status).toBe("missed"));
    phone.call.mockImplementationOnce(async () => { phone.delegate.onCallHangup(); throw new Error("no microphone"); });
    await act(async () => { useCallStore.getState().dialFromBrowser!("9876543210"); });
    await waitFor(() => expect(last().status).toBe("failed"));
    dial(); act(() => phone.delegate.onCallAnswered());
    act(() => phone.delegate.onServerDisconnect());
    expect(last().status).toBe("ended");
    // One start and one final report per call, plus one answer.
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(saved()).toHaveLength(9);
  });
  it("keeps retrying a finished call until the CRM is reachable again", async () => {
    mount(); const phone = await ready();
    vi.useFakeTimers();
    vi.mocked(dialixaApi.saveBrowserCall).mockRejectedValue(new Error("offline"));
    dial(); act(() => phone.delegate.onCallAnswered()); act(() => phone.delegate.onCallHangup());
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    const attempts = saved().length;
    vi.mocked(dialixaApi.saveBrowserCall).mockResolvedValue();
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(saved()).toHaveLength(attempts + 1);
    expect(saved().at(-1)![1].status).toBe("ended");
    await act(async () => { await vi.advanceTimersByTimeAsync(600_000); });
    expect(saved()).toHaveLength(attempts + 1);
  });
  it("saves the call when the page is closed during it", async () => {
    const fetchMock = vi.fn(async () => ({})); vi.stubGlobal("fetch", fetchMock);
    mount(); const phone = await ready(); dial(); act(() => phone.delegate.onCallAnswered());
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    const [url, options] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(`/dialer/browser-calls/${saved()[0][0]}`);
    expect(options).toMatchObject({ method: "PUT", keepalive: true });
    expect(JSON.parse(String(options.body))).toMatchObject({ status: "ended", number: "9876543210" });
  });
  it("returns to ready when the call cannot start, and never dials twice at once", async () => {
    mount(); const phone = await ready();
    phone.call.mockRejectedValueOnce(new Error("no microphone"));
    await act(async () => { useCallStore.getState().dialFromBrowser!("9876543210"); });
    expect(screen.getByRole("alert").textContent).toContain("no microphone");
    dial(); dial();
    expect(phone.call).toHaveBeenCalledTimes(2);
  });
});

describe("combined calls and team chat", () => {
  const workspace = <><TeamChat /><CommunicationsHub /><PhoneWorkspace ownerId={owner} /></>;
  it("keeps one SIP client while calling, answering, muting, chatting, expanding and ending", async () => {
    let rows: any[] = [];
    vi.mocked(apiClient.get).mockImplementation(async (url) => ({ data: { success: true, data: String(url).endsWith("/branches") ? [{ _id: branch, name: "Test branch" }] : String(url).includes("/messages") ? { rows, nextBefore: null } : [] } }) as any);
    vi.mocked(apiClient.post).mockImplementation(async (_url, body: any) => {
      const row = { _id: "message-1", ...body, sender: { _id: owner, name: "Test agent" }, createdAt: new Date().toISOString() };
      rows = [...rows, row]; return { data: { success: true, data: row } } as any;
    });
    mount(workspace);
    fireEvent.click(screen.getByRole("button", { name: "Open calls and chat" }));
    const phone = await ready();
    fireEvent.change(screen.getByLabelText("Customer phone number"), { target: { value: "9876543210" } });
    fireEvent.click(screen.getByRole("button", { name: "Call customer" }));
    expect(phone.call).toHaveBeenCalledOnce();
    expect(phone.call.mock.calls[0][0]).toBe("sip:9876543210@example.test");
    // The click-to-call API would ring this browser instead of the customer.
    expect(dialixaApi.call).not.toHaveBeenCalled();
    act(() => phone.call.mock.calls[0][2].requestDelegate.onProgress({}));
    expect(screen.getByText("Ringing customer…")).toBeTruthy();
    act(() => phone.delegate.onCallAnswered());
    await screen.findByRole("button", { name: "Mute", exact: true });
    fireEvent.click(screen.getByRole("button", { name: "Mute", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Team chat", exact: true }));
    const draft = await screen.findByLabelText("Message to branch");
    fireEvent.change(draft, { target: { value: "Test message during a call" } });
    fireEvent.click(screen.getByRole("button", { name: "Calls", exact: true }));
    expect(phone.track.enabled).toBe(false);
    expect(screen.getByRole("button", { name: "Unmute" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Team chat", exact: true }));
    expect((screen.getByLabelText("Message to branch") as HTMLTextAreaElement).value).toBe("Test message during a call");
    fireEvent.click(screen.getByRole("button", { name: "Send", exact: true }));
    await screen.findByText("Test message during a call");
    expect(apiClient.post).toHaveBeenCalledOnce();
    expect(phone.disconnect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Calls", exact: true }));
    fireEvent.click(screen.getByRole("link", { name: "Open full dialer" }));
    expect(sip.phones).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Unmute" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "End", exact: true }));
    await screen.findByText("Call ended.");
    expect(useCallStore.getState().browserPhone?.busy).toBe(false);
  });
  it("retries an unconfirmed chat send with the same idempotency ID", async () => {
    vi.mocked(apiClient.post).mockRejectedValueOnce(new Error("network lost")).mockResolvedValueOnce({ data: { success: true, data: {} } } as any);
    mount(workspace);
    act(() => useCommunicationsStore.getState().setPanel("chat"));
    fireEvent.change(await screen.findByLabelText("Message to branch"), { target: { value: "Safe retry" } });
    fireEvent.click(screen.getByRole("button", { name: "Send", exact: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry sending" }));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(apiClient.post).mock.calls;
    expect(first[1]).toEqual(second[1]);
    expect((first[1] as any).clientMessageId).toMatch(/^[0-9a-f-]{36}$/);
  });
});
