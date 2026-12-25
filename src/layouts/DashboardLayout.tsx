import { Outlet, useLocation } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/store/auth.store";
import { nineanceApi } from "@/services/nineanceApi";
import { BrowserPhone } from "@/features/dialer/components/BrowserPhone";
import TeamChat from "@/features/teamChat/TeamChat";
import Header from "./components/Header";
import Sidebar from "./components/Sidebar";
import { useSidebarStore } from "@/store/sidebar.store";
import { ActiveContestPopup } from "@/features/contests/components/ActiveContestPopup";
import { DailyReportReminder } from "@/features/dailyReports";

const DashboardLayout = () => {
  const userId = useAuthStore((s) => s.user?._id);
  const { pathname } = useLocation();
  const onDialerPage = pathname === "/dialer";
  const session = useQuery({
    queryKey: ["nineance", "session", userId],
    queryFn: nineanceApi.session,
    enabled: !!userId && (onDialerPage || pathname === "/leads"),
    retry: false,
    staleTime: 30000,
  });
  const collapsed = useSidebarStore((s) => s.collapsed);

  return (
    <div className="min-h-screen bg-background">
      <Sidebar />
      <Header />
      <ActiveContestPopup />

      {/* Employees only: floating reminder while today's report is due */}
      <DailyReportReminder />
      <TeamChat />

      <main
        className={`pt-16 min-h-screen transition-all duration-300 ${
          collapsed ? "lg:pl-20" : "lg:pl-72"
        }`}
      >
        <div className="p-lg">
          {userId && session.data?.browserPhone && session.data.canCall && (
            <BrowserPhone key={userId} ownerId={userId} onDialerPage={onDialerPage} />
          )}
          <Outlet />
        </div>
      </main>
    </div>
  );
};

export default DashboardLayout;
