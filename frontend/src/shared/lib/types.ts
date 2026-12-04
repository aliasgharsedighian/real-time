export interface Profile {
  showLastSeen?: boolean;
  id: number;
  firstname: string | null;
  lastname: string | null;
  address: string | null;
  avatarId?: string | null;
}

export interface User {
  id: number;
  email: string | null;
  deletedAt?: string | null;
  phoneNumber?: string | null;
  username?: string | null;
  role?: "USER" | "ADMIN";
  profile: Profile | null;
}

export interface ApiResponse<T> {
  statusCode?: number;
  status?: number;
  message: string;
  data: T;
}

export const deletedAccountName = "Deleted Account";

type DisplayUser = Pick<User, "email" | "phoneNumber" | "deletedAt"> & {
  profile: Pick<Profile, "firstname" | "lastname"> | null;
};

export function displayName(user: DisplayUser | null | undefined) {
  if (user?.deletedAt) return deletedAccountName;
  return (
    [user?.profile?.firstname, user?.profile?.lastname]
      .filter(Boolean)
      .join(" ") ||
    user?.email ||
    user?.phoneNumber ||
    "User"
  );
}
