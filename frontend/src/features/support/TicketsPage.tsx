import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, Paperclip, Send, X } from "lucide-react";
import { useParams } from "react-router-dom";
import { DashboardLink, useDashboardNavigate } from "@/app/dashboard-navigation";
import { useSessionStore } from "@/features/auth/session-store";
import { errorMessage } from "@/shared/lib/api";
import { useConnectionWait } from "@/shared/lib/connection";
import { Button } from "@/shared/ui/button";
import {
  createTicket, listTickets, replyToTicket, statusLabels, ticketDetail, ticketImage,
  ticketsKey, topics, type Ticket, type TicketMessage, type Topic,
} from "./api";

const statusClass = {
  open: "border-brand/30 text-brand",
  review: "border-amber-500/30 text-amber-700 dark:text-amber-300",
  closed: "border-border text-muted-foreground",
};
const textareaClass = "w-full resize-y rounded-xl border border-input bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-ring";
const ticketPolling = {
  refetchInterval: 60_000,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  retry: false,
} as const;

function TicketStatus({ status }: Pick<Ticket, "status">) {
  return <span className={`w-fit shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium ${statusClass[status]}`}>{statusLabels[status]}</span>;
}

function ImageInput({ file, setFile }: { file?: File; setFile: (value?: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Choose a ticket image"
        hidden
        onChange={(event) => {
          setFile(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }}
      />
      <Button type="button" variant="outline" onClick={() => input.current?.click()}><Paperclip /> {file ? "Replace image" : "Attach image"}</Button>
      {file && (
        <div className="flex min-w-0 items-center gap-1">
          <span className="truncate text-sm text-muted-foreground" dir="auto">{file.name}</span>
          <Button type="button" variant="ghost" size="icon" aria-label="Remove image" onClick={() => setFile()}><X /></Button>
        </div>
      )}
    </div>
  );
}

function TicketList() {
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const queryKey = ticketsKey(identity);
  const navigate = useDashboardNavigate();
  const cache = useQueryClient();
  const [page, setPage] = useState(1);
  const [topic, setTopic] = useState<Topic | "">("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File>();
  const query = useQuery({
    queryKey: [...queryKey, "list", page],
    queryFn: ({ signal }) => listTickets(page, signal),
    ...ticketPolling,
  });
  const creation = useMutation({
    mutationFn: () => createTicket(topic as Topic, description, file),
    onSuccess: ({ id }) => {
      void cache.invalidateQueries({ queryKey, refetchType: "none" });
      navigate(`/dashboard/tickets/${id}`);
    },
  });
  const oversized = !!file && file.size > 5 * 1024 * 1024;
  const waiting = useConnectionWait(query.error);
  const canCreate = !!topic && !!description.trim() && !oversized && !creation.isPending;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canCreate) creation.mutate();
  }
  return (
    <div className="brand-scene flex-1 p-4 sm:p-8">
      <div className="mx-auto grid max-w-4xl gap-5">
        <section className="brand-panel rounded-2xl p-4 sm:p-6">
          <h2 className="mb-4 text-lg font-semibold">New ticket</h2>
          <form onSubmit={submit}>
            <fieldset disabled={creation.isPending} className="space-y-4">
              <label className="grid gap-2 text-sm font-medium">
                Subject
                <select required value={topic} onChange={(event) => setTopic(event.target.value as Topic | "")}
                  className="min-h-11 rounded-lg border border-input bg-background px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring">
                  <option value="">Select a subject</option>
                  {Object.entries(topics).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <label className="grid gap-2 text-sm font-medium">
                Description
                <textarea className={textareaClass} required maxLength={4000} rows={5} value={description} onChange={(event) => setDescription(event.target.value)}
                  dir="auto" placeholder={topic === "USER_REPORT" ? "Describe what happened and identify the account." : "Describe the issue or share your feedback."} />
              </label>
              <ImageInput file={file} setFile={setFile} />
              {oversized && <p role="alert" className="text-sm text-destructive">Choose an image up to 5 MB.</p>}
              {creation.isError && <p role="alert" className="text-sm text-destructive">{errorMessage(creation.error)}</p>}
              <Button type="submit" disabled={!canCreate}>{creation.isPending ? "Submitting…" : "Submit ticket"}</Button>
            </fieldset>
          </form>
        </section>
        <section className="brand-panel rounded-2xl p-4 sm:p-6">
          <h2 className="mb-3 text-lg font-semibold">My tickets</h2>
          {(query.isPending || (!query.data && waiting)) && <p role="status" className="text-sm text-muted-foreground">Loading tickets…</p>}
          {query.isError && !waiting && <p role="alert" className="text-sm text-destructive">{errorMessage(query.error)} <Button variant="link" onClick={() => void query.refetch()}>Retry</Button></p>}
          {query.data?.total === 0 && <p className="text-sm text-muted-foreground">You haven’t submitted a ticket yet.</p>}
          <ul className="divide-y divide-border">
            {query.data?.data.map((ticket) => <li key={ticket.id}>
              <DashboardLink to={`/dashboard/tickets/${ticket.id}`} className="flex min-w-0 items-center gap-3 rounded-lg px-2 py-3 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium" dir="auto">{ticket.subject}</p>
                  <p className="text-xs text-muted-foreground">#{ticket.id} · {new Date(ticket.createdAt).toLocaleDateString()}</p>
                </div>
                <TicketStatus status={ticket.status} /><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </DashboardLink>
            </li>)}
          </ul>
          {!!query.data && (page > 1 || query.data.total > 25) && <div className="mt-4 flex items-center gap-2">
            <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span className="text-sm text-muted-foreground">Page {page}</span>
            <Button variant="outline" disabled={page * 25 >= query.data.total} onClick={() => setPage(page + 1)}>Next</Button>
          </div>}
        </section>
      </div>
    </div>
  );
}

function TicketImage({ ticketId, messageId, image }: { ticketId: number; messageId: number; image: NonNullable<TicketMessage["image"]> }) {
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const query = useQuery({
    queryKey: [...ticketsKey(identity), "image", ticketId, messageId],
    queryFn: ({ signal }) => ticketImage(ticketId, messageId, signal),
    staleTime: Infinity,
  });
  const [resource, setResource] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    if (!query.data) return;
    const url = URL.createObjectURL(query.data);
    setResource({ blob: query.data, url });
    return () => URL.revokeObjectURL(url);
  }, [query.data]);
  if (query.isError) return <Button variant="link" onClick={() => void query.refetch()}>Retry image</Button>;
  if (!resource || resource.blob !== query.data) return <p className="text-xs text-muted-foreground">Loading image…</p>;
  return <a href={resource.url} target="_blank" rel="noreferrer" aria-label="Open attached image">
    <img src={resource.url} width={image.width} height={image.height} alt="Ticket attachment" className="max-h-80 w-auto max-w-full rounded-xl object-contain" />
  </a>;
}

function TicketConversation({ id }: { id: number }) {
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const cache = useQueryClient();
  const queryKey = [...ticketsKey(identity), "detail", id];
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => ticketDetail(id, signal),
    ...ticketPolling,
  });
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File>();
  const log = useRef<HTMLOListElement>(null);
  const followLatest = useRef(true);
  const last = query.data?.messages.at(-1);
  useLayoutEffect(() => {
    if (log.current && followLatest.current) log.current.scrollTop = log.current.scrollHeight;
  }, [last?.id, last?.createdAt]);
  const reply = useMutation({
    mutationFn: () => replyToTicket(id, description, file),
    onSuccess: async () => {
      followLatest.current = true;
      setDescription("");
      setFile(undefined);
      await cache.invalidateQueries({ queryKey });
    },
    onError: () => { void cache.invalidateQueries({ queryKey }); },
  });
  const oversized = !!file && file.size > 5 * 1024 * 1024;
  const waiting = useConnectionWait(query.error);
  const canReply = !!(description.trim() || file) && !oversized && !reply.isPending && query.data?.status !== "closed";
  return <div className="chat-scene flex min-h-0 flex-1 flex-col">
    <div className="flex shrink-0 items-center gap-3 border-b border-border bg-card/90 px-3 py-3 sm:px-5">
      <Button asChild size="icon" variant="ghost"><DashboardLink to="/dashboard/tickets" aria-label="Back to tickets"><ArrowLeft /></DashboardLink></Button>
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-semibold" dir="auto">{query.data?.subject ?? `Ticket #${id}`}</h2>
        {query.data && <p className="text-xs text-muted-foreground">Ticket #{id}</p>}
      </div>
      {query.data && <TicketStatus status={query.data.status} />}
    </div>
    {(query.isPending || (!query.data && waiting)) && <p role="status" className="p-5 text-sm text-muted-foreground">Loading ticket…</p>}
    {query.isError && !waiting && <p role="alert" className="p-5 text-sm text-destructive">{errorMessage(query.error)} <Button variant="link" onClick={() => void query.refetch()}>Retry</Button></p>}
    {query.data && <>
      <ol ref={log} aria-label="Ticket conversation"
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5"
        onScroll={(event) => {
          const element = event.currentTarget;
          followLatest.current = element.scrollHeight - element.scrollTop - element.clientHeight < 100;
        }}>
        {query.data.messages.map((message) => <li key={message.id ?? "initial"}
          className={`message-bubble max-w-[90%] space-y-2 rounded-2xl px-4 py-3 text-sm sm:max-w-[75%] ${message.fromStaff ? "message-incoming self-start" : "message-own self-end"}`}>
          <p className="text-xs font-medium text-brand">{message.fromStaff ? "Support" : "You"}</p>
          {message.description && <p dir="auto" className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{message.description}</p>}
          {message.image && message.id !== null && <TicketImage ticketId={id} messageId={message.id} image={message.image} />}
          <time dateTime={message.createdAt} className="block text-xs text-muted-foreground">{new Date(message.createdAt).toLocaleString()}</time>
        </li>)}
      </ol>
      <div className="shrink-0 border-t border-border bg-card/90 p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:px-5">
        {reply.isError && <p role="alert" className="mb-2 text-sm text-destructive">{errorMessage(reply.error)}</p>}
        {query.data.status === "closed" ? <p className="text-center text-sm text-muted-foreground">This ticket is closed.</p> :
          <form onSubmit={(event) => { event.preventDefault(); if (canReply) reply.mutate(); }}>
            <fieldset disabled={reply.isPending} className="space-y-2">
              <textarea className={textareaClass} aria-label="Add a description" value={description} maxLength={4000} rows={2}
                dir="auto" placeholder="Add a description…" onChange={(event) => setDescription(event.target.value)} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <ImageInput file={file} setFile={setFile} />
                <Button type="submit" disabled={!canReply}><Send /> {reply.isPending ? "Sending…" : "Send"}</Button>
              </div>
              {oversized && <p role="alert" className="text-sm text-destructive">Choose an image up to 5 MB.</p>}
            </fieldset>
          </form>}
      </div>
    </>}
  </div>;
}

export default function TicketsPage() {
  const { ticketId } = useParams();
  if (ticketId === undefined) return <TicketList />;
  const id = Number(ticketId);
  if (!/^\d+$/.test(ticketId) || !Number.isInteger(id) || id < 1 || id > 2147483647) {
    return <p className="p-5 text-sm">Ticket unavailable. <DashboardLink className="text-brand underline" to="/dashboard/tickets">Back to tickets</DashboardLink></p>;
  }
  return <TicketConversation key={id} id={id} />;
}
