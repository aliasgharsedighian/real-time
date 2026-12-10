import { lazy, Suspense } from "react";
import { Navigate, Outlet, useLocation, useMatch, type RouteObject } from "react-router-dom";
import { completeProfilePath, legacyCompleteProfilePath } from "./dashboard-navigation";
import { ProtectedRoute } from "@/features/auth/ProtectedRoute";
import HomePage from "@/pages/HomePage";
import { BrandLoading } from "@/shared/components/BrandLoading";
import {
  ChatHeaderSkeleton,
  ChatListSkeleton,
  ChatRoomSkeleton,
} from "@/features/chat/components/ChatLoading";

const ChatLayout = lazy(() => import("./layouts/ChatLayout"));
const DashboardPage = lazy(() => import("@/pages/DashboardPage"));
const LoginPage = lazy(() => import("@/pages/LoginPage"));
const ProfilePage = lazy(() => import("@/features/profile/ProfilePage"));
const CompleteProfilePage = lazy(() => import("@/features/profile/CompleteProfilePage"));
const SettingsPage = lazy(() => import("@/pages/SettingsPage"));
const ChangePasswordPage = lazy(() => import("@/pages/ChangePasswordPage"));
const StorageUsagePage = lazy(() => import("@/pages/StorageUsagePage"));
const StorageSubscriptionsPage = lazy(() => import("@/pages/StorageUsagePage").then(({ StorageSubscriptionsPage }) => ({ default: StorageSubscriptionsPage })));
const TicketsPage = lazy(() => import("@/features/support/TicketsPage"));
const DevicesPage = lazy(() => import("@/features/profile/DevicesPage"));
const ChatPage = lazy(() => import("@/features/chat/ChatPage"));
const ChannelInvitePage = lazy(() => import("@/features/chat/ChannelInvitePage"));
const CallsPage = lazy(() => import("@/features/calls/CallsPage"));
const CallPage = lazy(() => import("@/features/calls/CallPage"));
const NotFoundPage = lazy(() => import("@/pages/NotFoundPage"));

function RouteBoundary() {
  const chat = useMatch("/dashboard/websocket/:chatId");
  const inbox = useMatch("/dashboard");
  return (
    <Suspense
      fallback={
        chat || inbox ? (
          <div className="flex h-dvh overflow-hidden">
            <div
              className={`${chat ? "hidden md:block" : "block"} w-full shrink-0 border-r border-sidebar-border bg-sidebar px-2 pt-28 md:w-[clamp(20rem,31vw,34rem)]`}
            >
              <ChatListSkeleton />
            </div>
            <div
              className={`${chat ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}
            >
              {chat && (
                <div className="flex min-h-16 items-center border-b border-border px-5">
                  <ChatHeaderSkeleton />
                </div>
              )}
              {chat && <ChatRoomSkeleton />}
            </div>
          </div>
        ) : (
          <BrandLoading />
        )
      }
    >
      <Outlet />
    </Suspense>
  );
}

function LegacyCompleteProfileRedirect() {
  const { search, hash, state } = useLocation();
  return <Navigate to={{ pathname: completeProfilePath, search, hash }} state={state} replace />;
}

export const routes: RouteObject[] = [
  {
    element: <RouteBoundary />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/settings", element: <Navigate to="/dashboard/settings" replace /> },
      { path: "/settings/change-password", element: <Navigate to="/dashboard/settings/change-password" replace /> },
      { path: "/login", element: <LoginPage /> },
      { path: "/login/password", element: <LoginPage step="password" /> },
      { path: "/login/forgot-password", element: <LoginPage step="forgot" /> },
      { path: "/login/verify", element: <LoginPage step="otp" /> },
      { path: "/login/new-password", element: <LoginPage step="new-password" /> },
      {
        element: <ProtectedRoute />,
        children: [
          { path: legacyCompleteProfilePath, element: <LegacyCompleteProfileRedirect /> },
          {
            path: "/dashboard",
            element: <ChatLayout />,
            children: [
              { index: true, element: <DashboardPage /> },
              { path: "profile", element: <ProfilePage /> },
              { path: completeProfilePath, element: <CompleteProfilePage /> },
              { path: "profile/devices", element: <DevicesPage /> },
              { path: "settings", element: <SettingsPage /> },
              { path: "settings/change-password", element: <ChangePasswordPage /> },
              { path: "settings/storage", element: <StorageUsagePage /> },
              { path: "settings/subscriptions", element: <StorageSubscriptionsPage /> },
              { path: "tickets/:ticketId?", element: <TicketsPage /> },
              { path: "calls", element: <CallsPage /> },
              { path: "calls/active", element: <CallPage /> },
              { path: "websocket/:chatId", element: <ChatPage /> },
              { path: "channels/join/:code", element: <ChannelInvitePage /> },
              { path: "*", element: <NotFoundPage /> },
            ],
          },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];
