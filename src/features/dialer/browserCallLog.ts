import axios from "axios";
import toast from "react-hot-toast";
import { dialixaApi, type BrowserCallReport } from "@/services/dialixaApi";
import { useAuthStore } from "@/store/auth.store";

// A phone hotspot can be offline for over a minute after a call, so keep trying.
const RETRY_DELAYS_MS = [2000, 5000, 15000, 30000, 60000, 120000];

type BrowserCall = Pick<BrowserCallReport, "direction" | "number" | "leadId">;
type Change = Omit<BrowserCallReport, keyof BrowserCall>;

/** Reports one call on the browser line to the CRM. Reports are safe to repeat or lose. */
export function trackBrowserCall(call: BrowserCall, onSaved: () => void) {
  const requestId = crypto.randomUUID();
  let latest = 0, answeredAt = 0, finished = false;

  const report = async (change: Change) => {
    const revision = ++latest;
    const body = { ...change, ...call };
    for (let attempt = 0; ; attempt++) {
      try {
        await dialixaApi.saveBrowserCall(requestId, body);
        return onSaved();
      } catch (error) {
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        const permanent = status !== undefined && status < 500 && status !== 408 && status !== 429;
        // A newer report carries the whole call, so stop repeating this one.
        if (revision !== latest) return;
        if (permanent || attempt >= RETRY_DELAYS_MS.length) {
          console.warn("[Dealquix] Call was not saved.", { status });
          if (finished) toast.error("This call could not be saved to call history.");
          return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
        if (revision !== latest) return;
      }
    }
  };

  const outcome = (sipCode?: number): Change => {
    if (answeredAt) return { status: "ended", talkSeconds: Math.max(1, Math.round((Date.now() - answeredAt) / 1000)) };
    if (sipCode === undefined || [408, 480, 487].includes(sipCode)) return { status: "missed", sipCode };
    return { status: [486, 600, 603].includes(sipCode) ? "rejected" : "failed", sipCode };
  };

  // Closing or reloading the page ends the call, and only a keepalive request survives it.
  const onPageHide = () => {
    if (finished) return;
    finished = true;
    latest++;
    void fetch(`${import.meta.env.VITE_API_URL}/dialer/browser-calls/${requestId}`, {
      method: "PUT", keepalive: true,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${useAuthStore.getState().accessToken}` },
      body: JSON.stringify({ ...outcome(), ...call }),
    }).catch(() => {});
  };
  window.addEventListener("pagehide", onPageHide);
  // A teammate may take an incoming call, so log one only once this line answers or misses it.
  if (call.direction !== "inbound") void report({ status: "started" });

  return {
    answered: () => {
      if (answeredAt || finished) return;
      answeredAt = Date.now();
      void report({ status: "answered" });
    },
    /** Forgets an incoming call that someone else answered. */
    discard: () => {
      finished = true;
      window.removeEventListener("pagehide", onPageHide);
    },
    finish: (sipCode?: number, notSent = false) => {
      if (finished) return;
      finished = true;
      window.removeEventListener("pagehide", onPageHide);
      void report(notSent ? { status: "failed" } : outcome(sipCode));
    },
  };
}
