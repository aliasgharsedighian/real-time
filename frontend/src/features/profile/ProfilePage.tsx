import { clearNotificationSession } from "@/features/notifications/browser-push";
import { DeleteAccount } from "./DeleteAccount";
import { AvatarEditor } from "./AvatarEditor";
import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { completeProfilePath, DashboardLink } from "@/app/dashboard-navigation";
import { ChevronRight, LogOut, MonitorSmartphone, UserRound } from "lucide-react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { revokeSession } from "@/features/auth/api";
import { useSession } from "@/features/auth/session-context";
import { useSessionStore } from "@/features/auth/session-store";
import { api, errorMessage, unwrap } from "@/shared/lib/api";
import type { ApiResponse, Profile, User } from "@/shared/lib/types";
import { displayName } from "@/shared/lib/types";
import { ProfilePhotoAvatar } from "./ProfilePhotoAvatar";
import { Brand } from "@/shared/components/Brand";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/ui/form";

const schema = z.object({
  firstname: z.string().trim().min(1, "Enter your first name.").max(80),
  lastname: z.string().trim().min(1, "Enter your last name.").max(80),
  showLastSeen: z.boolean(),
});
type Values = z.infer<typeof schema>;

export default function ProfilePage() {
  const { user } = useSession();
  const { hash, state } = useLocation();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const [pending, setPending] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { firstname: "", lastname: "", showLastSeen: true },
  });
  const { reset } = form;
  useEffect(() => {
    reset({
      firstname: user?.profile?.firstname ?? "",
      lastname: user?.profile?.lastname ?? "",
      showLastSeen: user?.profile?.showLastSeen ?? true,
    });
  }, [user, reset]);
  async function submit(values: Values) {
    setPending(true);
    try {
      const { data } = await api.put<ApiResponse<Profile>>(
        "auth/update-profile",
        values,
      );
      const profile = unwrap(data);
      if (!profile) throw new Error("The profile could not be saved.");
      cache.setQueryData<User>(["session", identity], (previous) =>
        previous ? { ...previous, profile } : previous,
      );
      await cache.invalidateQueries({ queryKey: ["chats", identity] });
      toast.success("Profile updated successfully");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setPending(false);
    }
  }
  async function logout() {
    const sessionId = useSessionStore.getState().sessionId;
    if (!sessionId) return;
    setLogoutPending(true);
    try {
      await clearNotificationSession().catch(() => {});
      await revokeSession(sessionId);
    } catch {
      toast.info("Signed out on this device. Server sign-out could not be confirmed.");
    } finally {
      setLogoutPending(false);
      if (!useSessionStore.getState().sessionId) navigate("/", { replace: true });
    }
  }

  if (hash === "#settings") return <Navigate to="/dashboard/settings" state={state} replace />;

  return (
    <div className="brand-scene flex-1 p-4 pb-8 sm:p-8">
      <div className="profile-artwork mx-auto mb-6 flex max-w-xl flex-col items-center gap-3 text-center">
        {user && (
          <>
            <ProfilePhotoAvatar
              userId={user.id}
              avatarId={user.profile?.avatarId}
              name={displayName(user)}
              canDelete
              className="size-24 border-2 border-primary text-3xl shadow-[0_0_35px_var(--brand-halo)]"
            />
            <AvatarEditor userId={user.id} />
          </>
        )}
        <h2 className="max-w-full truncate text-2xl font-semibold">
          {displayName(user)}
        </h2>
        <p className="max-w-full truncate text-sm text-muted-foreground">
          {user?.username ? `@${user.username}` : "Your BatGram account"}
        </p>
      </div>
      <Card className="brand-panel mx-auto max-w-xl rounded-3xl">
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>Update your profile</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(submit)} className="space-y-6">
              {(["firstname", "lastname"] as const).map((name) => (
                <FormField
                  key={name}
                  control={form.control}
                  name={name}
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Input
                          label={name === "firstname" ? "First name" : "Last name"}
                          placeholder={name === "firstname" ? "e.g. Alex" : "e.g. Morgan"}
                          autoComplete={
                            name === "firstname" ? "given-name" : "family-name"
                          }
                          {...field}
                          disabled={pending}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ))}
              <FormField
                control={form.control}
                name="showLastSeen"
                render={({ field, fieldState }) => (
                  <FormItem className="rounded-2xl border border-border p-4">
                    <div className="flex items-center justify-between gap-3">
                      <FormLabel>Show my last seen</FormLabel>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          disabled={pending}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </div>
                    <FormDescription className="text-xs leading-5">
                      <span className="block" aria-live="polite">
                        <strong className="font-medium text-foreground">
                          {field.value
                            ? "You can see each other’s online status and last seen when both of you enable this setting."
                            : "Your online status and last seen are hidden both ways. Typing is still visible."}
                        </strong>
                        {fieldState.isDirty && " · Save with Update"}
                      </span>
                    </FormDescription>
                  </FormItem>
                )}
              />
              <Button disabled={pending} type="submit" className="w-full">
                {pending ? "Saving…" : "Update"}
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>
      <DashboardLink to={completeProfilePath}
        className="brand-panel mx-auto mt-5 flex max-w-xl items-center gap-3 rounded-3xl p-5 text-sm font-semibold hover:bg-muted/40">
        <UserRound className="size-5 text-brand" aria-hidden="true" />
        <span className="flex-1">Edit profile details</span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
      </DashboardLink>
      <DashboardLink
        to="/dashboard/profile/devices"
        className="brand-panel mx-auto mt-5 flex max-w-xl items-center gap-3 rounded-3xl p-5 text-sm font-semibold transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <MonitorSmartphone className="size-5 text-brand" aria-hidden="true" />
        <span className="flex-1">Devices</span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
      </DashboardLink>
      <div className="mx-auto mt-5 max-w-xl">
        <Button
          variant="outline"
          className="min-h-11 w-full"
          disabled={logoutPending}
          onClick={() => void logout()}
        >
          <LogOut aria-hidden="true" />
          {logoutPending ? "Logging out…" : "Logout"}
        </Button>
      </div>
      <DeleteAccount />
      <Brand className="mx-auto mt-8 w-32 opacity-70" />
    </div>
  );
}
