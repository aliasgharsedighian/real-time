import { lazy, Suspense, type ComponentType } from "react";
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

function lazyRoute<Props>(load: () => Promise<{ default: ComponentType<Props> }>) {
  return lazy<ComponentType<Props>>(async () => {
    // The production worker already precaches route chunks.
    if (!navigator.onLine && (import.meta.env.DEV || !navigator.serviceWorker?.controller))
      await new Promise<void>((resolve) => window.addEventListener("online", () => resolve(), { once: true }));
    return load();
  });
}

const ChatLayout = lazyRoute(() => import("./layouts/ChatLayout"));
const DashboardPage = lazyRoute(() => import("@/pages/DashboardPage"));
const LoginPage = lazyRoute(() => import("@/pages/LoginPage"));
const ProfilePage = lazyRoute(() => import("@/features/profile/ProfilePage"));
const CompleteProfilePage = lazyRoute(() => import("@/features/profile/CompleteProfilePage"));
const SettingsPage = lazyRoute(() => import("@/pages/SettingsPage"));
const ChangePasswordPage = lazyRoute(() => import("@/pages/ChangePasswordPage"));
const StorageUsagePage = lazyRoute(() => import("@/pages/StorageUsagePage"));
const StorageSubscriptionsPage = lazyRoute(async () => {
  const { StorageSubscriptionsPage } = await import("@/pages/StorageUsagePage");
  return { default: StorageSubscriptionsPage };
});
const TicketsPage = lazyRoute(() => import("@/features/support/TicketsPage"));
const DevicesPage = lazyRoute(() => import("@/features/profile/DevicesPage"));
const ChatPage = lazyRoute(() => import("@/features/chat/ChatPage"));
const ChannelInvitePage = lazyRoute(() => import("@/features/chat/ChannelInvitePage"));
const CallsPage = lazyRoute(() => import("@/features/calls/CallsPage"));
const CallPage = lazyRoute(() => import("@/features/calls/CallPage"));
const NotFoundPage = lazyRoute(() => import("@/pages/NotFoundPage"));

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
