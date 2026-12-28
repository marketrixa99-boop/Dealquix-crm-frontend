import { create } from "zustand";
type Tool = "dialer" | "chat";
type Panel = Tool | null;
export const useCommunicationsStore = create<{ panel: Panel; lastPanel: Tool; setPanel: (panel: Panel) => void }>((set) => ({
  panel: null,
  lastPanel: "dialer",
  setPanel: (panel) => set((state) => ({ panel, lastPanel: panel ?? state.lastPanel })),
}));
