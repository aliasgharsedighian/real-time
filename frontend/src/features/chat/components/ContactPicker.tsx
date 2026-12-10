import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X, Search, UserRoundSearch } from "lucide-react";
import { useSessionStore } from "@/features/auth/session-store";
import { useSession } from "@/features/auth/session-context";
import { Input } from "@/shared/ui/input";
import { Checkbox } from "@/shared/ui/checkbox";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { displayName, type User } from "@/shared/lib/types";
import { errorMessage } from "@/shared/lib/api";
import { searchUsers } from "../api";

const usernamePattern = /^@?[A-Za-z0-9_]{3,32}$/;
const namePattern = /^(?=(?:[^\p{L}\p{N}]*[\p{L}\p{N}]){3})[^@\p{Cc}]+$/u;

export function ContactPicker({
  selected,
  onChange,
  excluded = [],
  limit = 99,
  disabled = false,
}: {
  selected: User[];
  onChange: (users: User[]) => void;
  excluded?: number[];
  limit?: number;
  disabled?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const term = search.trim();
  const canSearch = usernamePattern.test(term) || namePattern.test(term);
  const searchReady = canSearch && term === debounced;
  const identity = useSessionStore((s) => s.tokens?.sessionId);
  const { user } = useSession();
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(term), 350);
    return () => clearTimeout(timer);
  }, [term]);
  const results = useQuery({
    queryKey: ["contacts", identity, searchReady ? debounced : null],
    queryFn: ({ signal }) => searchUsers(debounced, signal),
    enabled: searchReady,
    retry: false,
  });
  const contacts =
    results.data?.filter(
      (contact) => contact.id !== user?.id && !excluded.includes(contact.id),
    ) ?? [];
  const loading = canSearch && (!searchReady || results.isPending);
  const showResults = searchReady && !loading && !results.isError;
  return (
    <div className="space-y-3">
      {!!selected.length && (
        <div
          className="flex max-h-28 flex-wrap gap-2 overflow-y-auto"
          aria-label="Selected contacts"
        >
          {selected.map((contact) => (
            <button
              key={contact.id}
              type="button"
              disabled={disabled}
              onClick={() =>
                onChange(selected.filter((c) => c.id !== contact.id))
              }
              aria-label={`Remove ${displayName(contact)} from selection`}
              className="flex min-h-9 max-w-full items-center gap-2 rounded-full bg-primary/10 px-3 text-xs text-brand"
            >
              <span className="truncate">{displayName(contact)}</span>
              <X className="size-3 shrink-0" />
            </button>
          ))}
        </div>
      )}
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" />
        <Input
          autoFocus
          aria-label="Search by name or username"
          placeholder="Search by name or username…"
          autoComplete="off"
          className="h-11 pl-9"
          value={search}
          maxLength={161}
          disabled={disabled}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div
        className="max-h-60 min-h-36 overflow-y-auto rounded-xl border border-border/70 bg-muted/20 p-1"
        aria-label="Contact results"
      >
        {(!canSearch || (showResults && !contacts.length)) && (
          <div role="status" className="flex min-h-32 flex-col items-center justify-center gap-1 px-4 py-4 text-center">
            <UserRoundSearch aria-hidden="true" className="mb-1 size-5 text-muted-foreground" />
            <p className="text-sm font-medium">
              {canSearch ? "No users found" : "Find people"}
            </p>
            <p className="text-xs text-muted-foreground">
              {canSearch ? "Try a different name or username."
                : term.startsWith("@") ? "Enter 3–32 letters, numbers, or underscores after @."
                : term.includes("@") ? "Use @ at the start of a username."
                : "Enter at least 3 characters from a name or username."}
            </p>
          </div>
        )}
        {loading && (
          <div role="status">
            <span className="sr-only">Searching for users…</span>
            {[1, 2].map((row) => (
              <div key={row} aria-hidden="true" className="flex min-h-16 items-center gap-3 px-3">
                <Skeleton className="size-4 shrink-0" />
                <Skeleton className="size-9 shrink-0 rounded-full" />
                <div className="grid flex-1 gap-2">
                  <Skeleton className="h-3 w-1/2" />
                  <Skeleton className="h-2.5 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        )}
        {searchReady && results.isError && (
          <div className="flex flex-col items-center gap-2 px-4 py-4 text-center">
            <p role="alert" className="text-sm text-destructive">{errorMessage(results.error)}</p>
            <Button type="button" variant="outline" size="sm" disabled={disabled || results.isFetching}
              onClick={() => void results.refetch()}>
              Try again
            </Button>
          </div>
        )}
        {showResults &&
          contacts.map((contact) => {
            const checked = selected.some((c) => c.id === contact.id);
            return (
              <label
                key={contact.id}
                className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl px-2 py-3 hover:bg-muted"
              >
                <Checkbox
                  checked={checked}
                  disabled={disabled || (!checked && selected.length >= limit)}
                  onCheckedChange={() =>
                    onChange(
                      checked
                        ? selected.filter((c) => c.id !== contact.id)
                        : [...selected, contact],
                    )
                  }
                />
                <IdentityAvatar
                  avatarId={contact.profile?.avatarId}
                  name={displayName(contact)}
                  className="size-9"
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {displayName(contact)}
                  </span>
                  {contact.username && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {`@${contact.username}`}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
      </div>
      {selected.length >= limit && (
        <p role="status" className="text-xs text-muted-foreground">
          {limit === 1
            ? "Remove the selected contact to choose someone else."
            : `You can select up to ${limit} people.`}
        </p>
      )}
    </div>
  );
}
