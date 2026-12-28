import { MessageSquare, MessagesSquare, Phone } from "lucide-react";
import { useLocation } from "react-router";
import { useAuthStore } from "@/store/auth.store";
import { useCallStore } from "@/store/call.store";
import { useCommunicationsStore } from "@/store/communications.store";
import { usePermissions } from "@/hooks/usePermissions";
import { PERMISSIONS } from "@/types/auth";

export function CommunicationsTabs() {
  const panel = useCommunicationsStore((s) => s.panel);
  const setPanel = useCommunicationsStore((s) => s.setPanel);
  const { hasPermission } = usePermissions();
  const busy = useCallStore((s) => !!s.browserPhone?.busy);
  if (!hasPermission(PERMISSIONS.CALL_INITIATE)) return null;
  return <nav aria-label="Communication tools" className="grid shrink-0 grid-cols-2 border-b border-outline-variant/25 px-5">
    <button type="button" aria-pressed={panel === "dialer"} onClick={() => setPanel("dialer")} className={`flex min-h-11 items-center justify-center gap-2 border-b-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-primary ${panel === "dialer" ? "border-primary text-primary" : "border-transparent text-on-surface-variant hover:text-primary"}`}><Phone size={15} />Calls{busy && <span aria-hidden="true" title="Call in progress" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}</button>
    <button type="button" aria-pressed={panel === "chat"} onClick={() => setPanel("chat")} className={`flex min-h-11 items-center justify-center gap-2 border-b-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-primary ${panel === "chat" ? "border-primary text-primary" : "border-transparent text-on-surface-variant hover:text-primary"}`}><MessageSquare size={15} />Team chat</button>
  </nav>;
}

export default function CommunicationsHub() {
  const userId = useAuthStore((s) => s.user?._id);
  const { pathname } = useLocation();
  const { hasPermission } = usePermissions();
  const canDial = hasPermission(PERMISSIONS.CALL_INITIATE);
  const panel = useCommunicationsStore((s) => s.panel);
  const lastPanel = useCommunicationsStore((s) => s.lastPanel);
  const setPanel = useCommunicationsStore((s) => s.setPanel);
  const busy = useCallStore((s) => !!s.browserPhone && s.browserPhone.ownerId === userId && s.browserPhone.busy);
  if (!userId) return null;
  return <button id="communications-trigger" type="button" hidden={!!panel} aria-label={panel ? "Minimize calls and chat" : "Open calls and chat"} aria-expanded={!!panel} aria-controls={panel === "chat" ? "team-chat-panel" : "floating-dialer"} title="Calls & team chat" onClick={() => setPanel(panel ? null : !canDial || pathname === "/dialer" ? "chat" : lastPanel)} className={`fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] right-4 z-[60] grid h-12 w-12 place-items-center rounded-full bg-primary text-on-primary shadow-lg ring-1 ring-primary/10 transition-colors hover:bg-primary-container focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary sm:right-6 ${panel ? "hidden" : ""}`}>
    <MessagesSquare size={22} aria-hidden="true" />
    {busy && <span aria-label="Call in progress" className="absolute right-0 top-0 h-3 w-3 rounded-full border-2 border-surface-container-lowest bg-emerald-400" />}
  </button>;
}
