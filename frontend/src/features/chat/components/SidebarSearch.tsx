import { useEffect, useState, type ReactNode } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { DashboardLink, useDashboardNavigate } from "@/app/dashboard-navigation";
import { useSessionStore } from "@/features/auth/session-store";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { Button } from "@/shared/ui/button";
import { errorMessage } from "@/shared/lib/api";
import { formatDateBasedOnToday } from "@/shared/lib/date";
import { chatKeys, createChat, searchSidebar } from "../api";
import { ChatListSkeleton } from "./ChatLoading";
import { SavedMessagesAvatar } from "./SavedMessagesAvatar";

const rowClass = "flex min-h-16 w-full items-center gap-3 rounded-xl px-2 py-2 text-start hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring";
const chatPath = (id: number) => `/dashboard/websocket/${id}`;

function SearchSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="rounded-md bg-sidebar-accent/70 px-2 py-1.5 text-xs font-medium text-muted-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

function SearchRow({
  result,
  detail,
  date,
}: {
  result: { title: string; avatarId: string | null; isDeleted?: boolean; isSaved?: boolean };
  detail?: ReactNode;
  date?: string;
}) {
  return (
    <>
      {result.isSaved ? (
        <SavedMessagesAvatar className="size-11" />
      ) : (
        <IdentityAvatar name={result.title} avatarId={result.avatarId} deleted={result.isDeleted} />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span dir="auto" className="truncate text-sm font-semibold">{result.title}</span>
          {date && (
            <time dateTime={date} className="shrink-0 text-xs text-muted-foreground">
              {formatDateBasedOnToday(date)}
            </time>
          )}
        </span>
        {detail && <span dir="auto" className="block truncate text-[0.8125rem] text-muted-foreground">{detail}</span>}
      </span>
    </>
  );
}

// Highlight the parts that matched literally, including individual words in approximate hits.
function SearchExcerpt({ text, term }: { text: string; term: string }) {
  const words = term.match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  const pattern = words.sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/[يیى]/gu, "[يیى]").replace(/[كک]/gu, "[كک]"))
    .join("|");
  if (!pattern) return text;
  return text.split(new RegExp(`(${pattern})`, "giu")).map((part, index) =>
    index % 2 ? <mark key={index} className="bg-transparent text-brand">{part}</mark> : part,
  );
}

export function SidebarSearch({ input, composing }: { input: string; composing: boolean }) {
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const [term, setTerm] = useState("");
  const cache = useQueryClient();
  const navigate = useDashboardNavigate();
  const queryKey = chatKeys.sidebarSearch(identity);
  const valid = /[\p{L}\p{N}]{3}/u.test(input);
  const settled = !composing && input === term;

  useEffect(() => {
    if (composing || !valid) return;
    const timer = setTimeout(() => setTerm(input), 350);
    return () => clearTimeout(timer);
  }, [composing, input, valid]);

  const results = useInfiniteQuery({
    queryKey: [...queryKey, settled ? term : ""],
    queryFn: ({ pageParam, signal }) => searchSidebar(term, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: valid && settled,
    staleTime: 15_000,
    gcTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const creation = useMutation({
    mutationFn: (id: number) => createChat([id]),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: chatKeys.list(identity) });
      void cache.invalidateQueries({ queryKey });
    },
  });

  if (!valid && !composing) {
    return <p role="status" className="p-4 text-sm text-muted-foreground">Enter at least three consecutive letters or numbers.</p>;
  }
  if (!settled || results.isPending) return <ChatListSkeleton />;

  const pages = results.data?.pages ?? [];
  const first = pages[0];
  if (!first) {
    return (
      <div className="space-y-3 p-4 text-center text-sm">
        <p role="alert">{errorMessage(results.error)}</p>
        <Button variant="outline" onClick={() => void results.refetch()}>Try again</Button>
      </div>
    );
  }

  const messages = pages.flatMap((page) => page.messages);
  return (
    <div aria-label="Search results" className="space-y-2">
      {first.chats.length > 0 && (
        <SearchSection title="Your chats">
          {first.chats.map((chat) => (
            <DashboardLink key={chat.chatId} to={chatPath(chat.chatId)} className={rowClass}>
              <SearchRow result={chat} detail={chat.username && <span className="text-brand">@{chat.username}</span>} />
            </DashboardLink>
          ))}
        </SearchSection>
      )}
      {first.people.length > 0 && (
        <SearchSection title="People">
          {first.people.map((person) => (
            <button key={person.id} type="button" className={rowClass} disabled={creation.isPending}
              onClick={() => creation.mutate(person.id, {
                onSuccess: (chat) => navigate(chatPath(chat.id)),
              })}>
              <SearchRow result={person} detail={creation.isPending && creation.variables === person.id
                ? "Opening…"
                : person.username && <span className="text-brand">@{person.username}</span>} />
            </button>
          ))}
          {creation.isError && <p role="alert" className="px-2 py-1 text-sm text-destructive">{errorMessage(creation.error)}</p>}
        </SearchSection>
      )}
      {messages.length > 0 && (
        <SearchSection title="Messages">
          {messages.map((message) => (
            <DashboardLink key={message.id} to={chatPath(message.chatId)} className={rowClass}
              state={{ activityTarget: { messageId: message.id } }}>
              <SearchRow result={message} date={message.createdAt}
                detail={<SearchExcerpt text={message.content} term={term} />} />
            </DashboardLink>
          ))}
          {results.isFetchNextPageError && (
            <p role="alert" className="px-2 py-1 text-sm text-destructive">{errorMessage(results.error)}</p>
          )}
          {results.hasNextPage && (
            <Button className="my-2 w-full" variant="outline" disabled={results.isFetching}
              onClick={() => void results.fetchNextPage()}>
              {results.isFetchingNextPage ? "Loading…" : "More messages"}
            </Button>
          )}
        </SearchSection>
      )}
      {!first.chats.length && !first.people.length && !messages.length && (
        <p role="status" className="p-4 text-center text-sm text-muted-foreground">No results found.</p>
      )}
    </div>
  );
}
