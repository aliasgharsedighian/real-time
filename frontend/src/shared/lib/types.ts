export interface Profile {
  showLastSeen?: boolean;
  id: number;
  firstname: string | null;
  lastname: string | null;
  address: string | null;
  avatarId?: string | null;
  bio?: string | null;
  birthDate?: string | null;
}

export interface User {
  id: number;
  email?: string | null;
  deletedAt?: string | null;
  phoneNumber?: string | null;
  username?: string | null;
  profileComplete?: boolean;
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

type DisplayUser = Pick<User, "username" | "deletedAt"> & {
  profile: Pick<Profile, "firstname" | "lastname"> | null;
};

export function displayName(user: DisplayUser | null | undefined) {
  if (user?.deletedAt) return deletedAccountName;
  return (
    [user?.profile?.firstname, user?.profile?.lastname]
      .filter(Boolean)
      .join(" ") ||
    user?.username ||
    "User"
  );
}
