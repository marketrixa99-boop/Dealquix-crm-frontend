import { MessageSquare, Minus } from "lucide-react";
import { CommunicationsTabs } from "./CommunicationsHub";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/services/apiClient";
import { useAuthStore } from "@/store/auth.store";
import { useCommunicationsStore } from "@/store/communications.store";
import { getErrorMessage } from "@/utils/getErrorMessage";

type Message = {
  _id: string;
  text: string;
  sender: { _id: string; name: string; role: string } | null;
  createdAt: string;
  clientMessageId: string;
};
type MessagePage = { rows: Message[]; nextBefore: string | null };
const inputClass =
  "w-full rounded-xl border border-outline-variant/40 bg-surface p-3 text-sm text-on-surface focus-visible:outline-2 focus-visible:outline-primary";
const get = async <T,>(path: string, params?: object) =>
  (await apiClient.get<{ data: T }>(`/team-chat${path}`, { params })).data.data;

function BranchChat({ userId }: { userId: string }) {
  const panel = useCommunicationsStore((s) => s.panel);
  const setPanel = useCommunicationsStore((s) => s.setPanel);
  const open = panel === "chat";
  const setOpen = (value: boolean) => setPanel(value ? "chat" : null);
  const [selectedBranch, setSelectedBranch] = useState("");
  const [before, setBefore] = useState<string>();
  const [draft, setDraft] = useState("");
  const [retry, setRetry] = useState<{
    branchId: string;
    text: string;
    clientMessageId: string;
  }>();
  const queryClient = useQueryClient();
  const sending = useRef(false);
  const end = useRef<HTMLDivElement>(null),
    textarea = useRef<HTMLTextAreaElement>(null);
  const branches = useQuery({
    queryKey: ["team-chat", userId, "branches"],
    queryFn: () => get<{ _id: string; name: string }[]>("/branches"),
    enabled: open,
    staleTime: 60000,
    retry: false,
  });
  const branchId = selectedBranch || branches.data?.[0]?._id || "";
  const messages = useQuery({
    queryKey: ["team-chat", userId, branchId, before || "latest"],
    queryFn: () => get<MessagePage>(`/${branchId}/messages`, { before }),
    enabled: open && !!branchId,
    refetchInterval: before ? false : 10000,
    refetchIntervalInBackground: false,
    retry: false,
  });
  const send = useMutation({
    mutationFn: async (payload: {
      branchId: string;
      text: string;
      clientMessageId: string;
    }) =>
      (
        await apiClient.post<{ data: Message }>(
          `/team-chat/${payload.branchId}/messages`,
          { text: payload.text, clientMessageId: payload.clientMessageId },
        )
      ).data.data,
    onSuccess: (_result, payload) => {
      sending.current = false;
      setDraft("");
      setRetry(undefined);
      setBefore(undefined);
      void queryClient.invalidateQueries({
        queryKey: ["team-chat", userId, payload.branchId],
      });
    },
  });
  const visibleMessages = messages.isError ? undefined : messages.data;
  const lastMessageId = visibleMessages?.rows.at(-1)?._id;
  useEffect(() => {
    if (open && !before) end.current?.scrollIntoView({ block: "nearest" });
  }, [open, before, lastMessageId]);
  useEffect(() => {
    if (open && branchId) textarea.current?.focus();
  }, [open, branchId]);
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => document.getElementById("communications-trigger")?.focus());
  };
  const changeBranch = (value: string) => {
    setSelectedBranch(value);
    setBefore(undefined);
    setDraft("");
    setRetry(undefined);
    send.reset();
  };
  const error = branches.error || messages.error || send.error;
  return (
    <>
      {open ? (
        <section
          id="team-chat-panel"
          role="dialog"
          aria-label="Branch team chat"
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
          }}
          className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] right-4 z-[60] flex h-[min(580px,calc(100dvh-3rem-env(safe-area-inset-bottom)))] w-[calc(100vw-2rem)] max-w-[360px] origin-bottom-right flex-col overflow-hidden rounded-2xl border border-outline-variant/40 bg-surface-container-lowest text-on-surface shadow-[0_16px_64px_-12px_rgba(11,28,48,0.25)] sm:right-6"
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-outline-variant/25 px-5 py-3">
            <div className="flex min-w-0 items-center gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/8 text-primary"><MessageSquare size={19} /></div><div><h2 className="text-sm font-bold tracking-tight">Calls & chat</h2><p className="mt-0.5 text-[11px] text-on-surface-variant">Your branch conversation</p></div></div>
            <button type="button" onClick={close} title="Minimize chat" aria-label="Minimize chat" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-on-surface-variant hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary"><Minus size={18} /></button>
          </header>
          <CommunicationsTabs />
          <div className="border-b border-outline-variant/20 p-3">
            <label className="text-xs font-bold">
              Branch
              <select
                disabled={send.isPending || !!retry}
                className={`${inputClass} mt-1`}
                value={branchId}
                onChange={(e) => changeBranch(e.target.value)}
              >
                <option value="" disabled>
                  Choose a branch
                </option>
                {branches.data?.map((branch) => (
                  <option key={branch._id} value={branch._id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="min-h-28 flex-1 overflow-y-auto overscroll-contain p-3">
            {branches.isPending ? (
              <p role="status" className="text-sm">
                Loading branches…
              </p>
            ) : null}
            {branches.data?.length === 0 ? (
              <p className="text-sm">
                No active branch assigned. Ask your administrator to assign a
                branch.
              </p>
            ) : null}
            {messages.isFetching && !messages.data && branchId ? (
              <p role="status" className="text-sm">
                Loading messages…
              </p>
            ) : null}
            {visibleMessages ? (
              <div className="mb-3 flex flex-wrap gap-3 text-xs">
                <button
                  type="button"
                  className="min-h-9 font-bold text-primary underline disabled:opacity-40"
                  disabled={!visibleMessages.nextBefore || messages.isFetching}
                  onClick={() => setBefore(visibleMessages.nextBefore!)}
                >
                  Older messages
                </button>
                {before ? (
                  <button
                    type="button"
                    className="min-h-9 font-bold text-primary underline"
                    onClick={() => setBefore(undefined)}
                  >
                    Back to latest
                  </button>
                ) : (
                  <span className="self-center text-on-surface-variant">
                    Latest 50 messages
                  </span>
                )}
              </div>
            ) : null}
            {visibleMessages?.rows.length === 0 ? (
              <p className="py-5 text-center text-sm text-on-surface-variant">
                No messages yet.
              </p>
            ) : null}
            <ol
              className="space-y-3"
              aria-label="Chat messages"
              aria-live="polite"
              aria-relevant="additions"
            >
              {visibleMessages?.rows.map((message) => (
                <li
                  key={message._id}
                  className={`max-w-[92%] rounded-2xl p-3 ${message.sender?._id === userId ? "ml-auto bg-primary/10" : "bg-surface-container-high"}`}
                >
                  <p className="mb-1 text-xs font-bold">
                    {message.sender?.name || "Former member"}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]">
                    {message.text}
                  </p>
                  <time
                    dateTime={message.createdAt}
                    className="mt-1 block text-[10px] text-on-surface-variant"
                  >
                    {new Date(message.createdAt).toLocaleString()}
                  </time>
                </li>
              ))}
            </ol>
            <div ref={end} />
          </div>
          {error ? (
            <div
              role="alert"
              className="border-t border-outline-variant/20 p-3 text-xs text-error"
            >
              <p>
                {getErrorMessage(error, "Chat could not load. Please retry.")}
              </p>
              {retry ? (
                <>
                  <p className="mt-1">
                    Delivery is unconfirmed. Retry safely before writing another
                    message.
                  </p>
                  <button
                    type="button"
                    className="mt-2 min-h-9 font-bold underline"
                    disabled={send.isPending}
                    onClick={() => send.mutate(retry)}
                  >
                    Retry sending
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="mt-2 min-h-9 font-bold underline"
                  onClick={() => {
                    void branches.refetch();
                    if (branchId) void messages.refetch();
                  }}
                >
                  Retry loading
                </button>
              )}
            </div>
          ) : null}
          <form
            className="border-t border-outline-variant/20 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim() || !branchId || sending.current || send.isPending || retry) return;
              sending.current = true;
              const payload = {
                branchId,
                text: draft.trim(),
                clientMessageId: crypto.randomUUID(),
              };
              setRetry(payload);
              send.mutate(payload);
            }}
          >
            <label htmlFor="team-chat-message" className="sr-only">
              Message to branch
            </label>
            <textarea
              ref={textarea}
              id="team-chat-message"
              rows={2}
              maxLength={2000}
              required
              disabled={!branchId || send.isPending || !!retry}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write to your branch team…"
              className={`${inputClass} resize-none disabled:opacity-50`}
            />
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[10px] text-on-surface-variant">
                {draft.length}/2000 · visible to branch and Head
              </span>
              <button
                type="submit"
                disabled={
                  !draft.trim() || !branchId || send.isPending || !!retry
                }
                className="min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-40"
              >
                {send.isPending ? "Sending…" : "Send"}
              </button>
            </div>
          </form>
        </section>
      ) : null}
    </>
  );
}
export default function TeamChat() {
  const userId = useAuthStore((state) => state.user?._id);
  return userId ? <BranchChat key={userId} userId={userId} /> : null;
}
