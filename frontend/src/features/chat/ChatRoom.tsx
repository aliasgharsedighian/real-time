import { LocationCard } from "./location/LocationCard";
import { locationMessage, readLocation, type Point } from "./location/coordinates";
import { MessageAttachmentList } from "./components/MessageAttachmentList";
import { ChatAnimationVideo } from "./components/ChatAnimationVideo";
import { AppleEmojiText, containsEmoji } from "./components/AppleEmojiText";
import { getMessageAnimation, type AnimationKind, type ChatAnimation } from "./chat-animations";
import { animationCatalogKey, animationLibraryKey, hidePublishedAnimation, removeSavedAnimation, saveAnimation, uploadAnimation, useAnimationCatalog, useSavedAnimations } from "./animation-api";
import { renderMessageActivity } from "./components/MessageActivity";
import { ReactionChips } from "./components/ReactionPicker";
import { MessageReaders } from "./components/MessageReaders";
import { ChannelViewCount } from "./components/ChannelViewCount";
import { useChannelViews } from "./hooks/use-channel-views";
import { UserInfoDialog } from "./components/UserInfoDialog";
import { MessageText, useMentionPicker } from "./components/MessageMentions";
import {
  applyReactionUpdate,
  keepLatestReactions,
  removeMessagesFromHistory,
} from "./message-cache";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSessionStore } from "@/features/auth/session-store";
import {
  chatKeys,
  deleteMessages,
  editMessage,
  forwardMessages,
  getPinnedMessages,
  readMessageMentions,
  readMessageReactions,
  setMessagePin,
  setMessageReaction,
} from "./api";
import type { Chat, History, Message, PhotoMessageAction, UnreadActivity } from "./types";
import { DeleteOptions } from "./components/DeleteOptions";
import {
  MessageInteraction,
  ForwardDialog,
  messageSummary,
} from "./components/MessageActions";
import { getSocket } from "./socket";
import { holdSocketForOperation } from "./socket-activity";
import { AtSign, Heart, MessageSquareReply, Reply, Pencil, Forward, Trash2, ArrowUpRight } from "lucide-react";
import { isDeletedAttachment } from "@/features/uploads/DeletedAttachment";
import { Media, LocalPreview, useFileUrl } from "@/features/uploads/Media";
import { MusicMessage } from "./components/MusicPlayback";
import { VoiceMessage } from "./components/VoicePlayback";
import { MessagePhotos, PhotoGallery } from "@/features/uploads/PhotoGallery";
import {
  maxAlbumPhotos,
  PhotoPreview,
  UploadingMedia,
  UploadingPhotos,
  type SelectedPhoto,
} from "./components/PhotoPreview";
import {
  discardFile,
  uploadFile,
  useUploadPolicy,
  validateUpload,
  validateDocument,
  type MediaFile,
} from "@/features/uploads/api";
import {
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { useLocation } from "react-router-dom";
import { SendIcon, Paperclip, X, Mic, Smile, ChevronDown, Image, FileText, Music, MapPin } from "lucide-react";
import { useSession } from "@/features/auth/session-context";
import { Button } from "@/shared/ui/button";
import { ChatMessageSkeleton } from "./components/ChatLoading";
import { formatMessageTime, localDateKey } from "@/shared/lib/date";
import { errorMessage } from "@/shared/lib/api";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { displayName, type User } from "@/shared/lib/types";
import type { useChatHistory } from "./hooks/use-chat-history";
import { useComposerGestures } from "./hooks/use-composer-gestures";
import { useMessageScroll } from "./hooks/use-message-scroll";
import { useMessageSearch } from "./message-search-context";
import { MessageSearchPanel } from "./components/MessageSearchPanel";
import {
  PinnedMessageBar,
  PinnedMessagesView,
} from "./components/PinnedMessages";
import {
  ChatDateNavigation,
  DaySeparator,
} from "./components/ChatDateNavigation";
import { useChatRoom } from "./hooks/use-chat-room";
import { useChatFileInput } from "./hooks/use-chat-file-input";

import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { useVoiceRecorder } from "./hooks/use-voice-recorder";
const EmojiPicker = lazy(() => import("./components/ChatEmojiPicker"));
const LocationSheet = lazy(() => import("./location/LocationSheet"));

type PhotoBatch = {
  photos: Map<number, SelectedPhoto>;
  active?: { key: number; controller: AbortController };
};

export interface ChatViewProps {
  chatId: number;
  history: ReturnType<typeof useChatHistory>;
  inboxChat?: Chat;
}

export interface MessageLayoutContext {
  message: Message;
  previous?: Message;
  next?: Message;
  firstUnread?: number;
  day: string;
  own: boolean;
  sender?: User | null;
}

interface ChatRoomProps extends Omit<ChatViewProps, "inboxChat"> {
  attention?: Chat["attention"];
  searchTitle: string;
  deletionOptions: {
    description: ReactNode;
    avatar?: { name: string; avatarId?: string | null; deleted?: boolean };
    everyoneLabel?: (ids: number[]) => string | undefined;
  };
  peerId?: number;
  readOnly?: boolean;
  composerNotice?: string;
  composerPlaceholder?: string;
  mentionParticipants?: History["users"];
  messageLayout?: (context: MessageLayoutContext) => {
    avatar: ReactNode;
    senderName?: string;
    continues?: boolean;
  };
  showMessageReaders?: boolean;
  shareTyping?: boolean;
  onOpenOriginalMessage?: (
    source: NonNullable<Message["savedFrom"]>,
    focusMessage: (id: number) => Promise<void>,
  ) => void;
  renderForwardedSender?: (sender: User) => ReactNode;
}

function renderLinkedForwardedSender(sender: User) {
  const name = displayName(sender);
  return (
    <UserInfoDialog userId={sender.id} label={`View profile of ${name}`}>
      Forwarded from {name}
    </UserInfoDialog>
  );
}

function ReplyPhotoThumbnail({ photoId, expired }: { photoId: string; expired?: boolean }) {
  const { url, error } = useFileUrl(expired ? undefined : photoId);
  if (expired || isDeletedAttachment(error)) return <span className="text-xs text-muted-foreground">Photo deleted</span>;
  if (!url) return null;
  return <img src={url} alt="" className="size-9 shrink-0 rounded object-cover" />;
}

export function ChatRoom({
  chatId,
  history,
  attention,
  searchTitle,
  deletionOptions,
  peerId,
  readOnly = false,
  composerNotice,
  composerPlaceholder = "Write your message…",
  mentionParticipants,
  messageLayout,
  showMessageReaders = true,
  shareTyping = true,
  onOpenOriginalMessage,
  renderForwardedSender = renderLinkedForwardedSender,
}: ChatRoomProps) {
  const { user } = useSession();
  const location = useLocation();
  const room = useChatRoom(chatId, !!history.data, peerId);
  const cannotCompose = readOnly || !!composerNotice;
  const channel = !!history.data?.chat?.channelVisibility;
  const cannotReact = (cannotCompose && !channel) || room.peerBlocked;
  const [input, setInput] = useState(
    () => sessionStorage.getItem(`beam-draft:${user?.id}:${chatId}`) ?? "",
  );
  const cache = useQueryClient();
  const pendingReactions = useRef(new Set<number>());
  const pendingPins = useRef(new Set<number>());
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const pins = useQuery({
    queryKey: chatKeys.pins(identity, chatId),
    queryFn: ({ signal }) => getPinnedMessages(chatId, signal),
    enabled: history.isSuccess,
    staleTime: 60_000,
  });
  const [pinsOpen, setPinsOpen] = useState(false);
  const pinListTrigger = useRef<HTMLButtonElement>(null);
  const refreshPins = useCallback(async () => {
    const queryKey = chatKeys.pins(identity, chatId);
    await cache.cancelQueries({ queryKey });
    await cache.invalidateQueries({ queryKey });
  }, [cache, identity, chatId]);
  const [reply, setReply] = useState<{ message: Message; photoId?: string }>();
  const [editing, setEditing] = useState<Message>();
  const savedDraft = useRef("");
  const [selected, setSelected] = useState<number[]>([]);
  const [deletion, setDeletion] = useState<{ ids: number[]; anchor?: HTMLElement }>();
  const [forwarding, setForwarding] = useState<{ ids: number[]; photoId?: string }>();
  const toggleSelected = (id: number) =>
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : current.length < 100
          ? [...current, id]
          : current,
    );
  const cancelEdit = useCallback(() => {
    setEditing(undefined);
    setInput(savedDraft.current);
  }, []);
  useEffect(() => {
    const socket = getSocket();
    const deleted = (event: { chatId: number; messageIds: number[] }) => {
      if (event.chatId !== chatId) return;
      void refreshPins();
      setSelected((current) =>
        current.filter((id) => !event.messageIds.includes(id)),
      );
      setReply((current) =>
        current && event.messageIds.includes(current.message.id) ? undefined : current,
      );
      if (editing && event.messageIds.includes(editing.id)) {
        setEditing(undefined);
        setInput(savedDraft.current);
      }
    };
    const updated = (message: Message) => {
      if (message.chatId !== chatId) return;
      if (message.pinnedAt) void refreshPins();
      setReply((current) =>
        current?.message.id === message.id ? { ...current, message } : current,
      );
    };
    socket.on("message:updated", updated);
    socket.on("message:deleted", deleted);
    return () => {
      socket.off("message:updated", updated);
      socket.off("message:deleted", deleted);
    };
  }, [chatId, editing, refreshPins]);
  const hasDraft = input.length > 0;
  const { startTyping, stopTyping } = room;
  useEffect(() => {
    if (hasDraft && shareTyping && !cannotCompose && !room.peerBlocked) startTyping();
    else stopTyping();
  }, [hasDraft, cannotCompose, room.peerBlocked, shareTyping, startTyping, stopTyping]);
  const policy = useUploadPolicy();
  const [file, setFile] = useState<File>();
  const recordedFile = useRef<File>(undefined);
  const [uploaded, setUploaded] = useState<MediaFile>();
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState<{ file: File; caption: string }>();
  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const [photoPreview, setPhotoPreview] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const photoBatch = useRef<PhotoBatch | null>(null);
  const [photoCaption, setPhotoCaption] = useState("");
  const [groupPhotos, setGroupPhotos] = useState(true);
  const [photoError, setPhotoError] = useState("");
  const photoKey = useRef(0);
  const sourceDraft = useRef("");
  const [gallery, setGallery] = useState<{
    message: Message;
    photos: MediaFile[];
    index: number;
    trigger: HTMLButtonElement;
  }>();
  const [sendError, setSendError] = useState("");
  const roomElement = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const composerMirror = useRef<HTMLDivElement>(null);
  const [composing, setComposing] = useState(false);
  const showComposerEmoji = !composing && containsEmoji(input);
  useEffect(() => {
    if (showComposerEmoji && composerMirror.current && textarea.current)
      composerMirror.current.scrollTop = textarea.current.scrollTop;
  }, [input, showComposerEmoji]);
  const mentionPicker = useMentionPicker(
    mentionParticipants,
    user?.id,
    input,
    setInput,
    textarea,
  );
  const mountComposer = useCallback((element: HTMLTextAreaElement | null) => {
    textarea.current = element;
    // Run once when the actual input mounts, including after history loads.
    // A stable ref avoids stealing focus again when messages or drafts change.
    element?.focus({ preventScroll: true });
  }, []);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const voice = useVoiceRecorder({
    onReady: (recording) => {
      recordedFile.current = recording;
      setFile(recording);
      setUploaded(undefined);
      setSendError("");
    },
    onError: setSendError,
  });
  const hasMessage = !!(input.trim() || file || uploaded);
  const mediaPicker = useRef<HTMLInputElement>(null);
  const musicPicker = useRef<HTMLInputElement>(null);
  const documentPicker = useRef<HTMLInputElement>(null);
  const documentFile = useRef<File>(undefined);
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  const [locationSheet, setLocationSheet] = useState<{ target: "compose" | Point; open: boolean }>();
  function closeLocation() {
    setLocationSheet(current => current && { ...current, open: false });
  }
  const uploadController = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      uploadController.current?.abort();
      photoBatch.current?.active?.controller.abort();
    },
    [],
  );
  const [pending, setPending] = useState(false);
  const [uploadingAnimation, setUploadingAnimation] = useState(false);
  const attachmentDisabled = pending || voice.active || !!editing || !policy.data;
  const messages = history.data?.messages;
  const savedAnimations = useSavedAnimations(
    identity,
    emojiOpen || !!messages?.some((message) => message.customAnimationId),
  );
  const animationCatalog = useAnimationCatalog(identity, emojiOpen);
  const [unreadBoundary, setUnreadBoundary] = useState<{ id?: number }>();
  // Capture the divider once for this room visit, independently of live receipts.
  if (messages && !unreadBoundary) {
    setUnreadBoundary({
      id: messages.find((message) =>
        history.data?.unreadIds.includes(message.id),
      )?.id,
    });
  }
  const firstUnread = unreadBoundary?.id;
  const unreadCount =
    history.data?.unreadCount ?? history.data?.unreadIds.length ?? 0;
  const search = useMessageSearch();
  const [focusedMessage, setFocusedMessage] = useState<{
    id: number;
    requestId: number;
    align?: "start" | "center";
  }>();
  const {
    container,
    content,
    bottom,
    nearBottom,
    atBottom,
    scrollToBottom,
    prefetch,
    visibleDay,
    scrolling,
    handleScroll,
  } = useMessageScroll({
    messages,
    loadingOlder: history.loadingOlder,
    canLoadOlder:
      !!(
        history.data?.window?.beforeId ??
        history.data?.olderCursor ??
        history.data?.nextPage
      ) &&
      !history.olderError &&
      !history.isFetching &&
      !history.navigating,
    loadOlder: history.loadOlder,
    focusMessage: focusedMessage,
    firstUnread,
  });
  const viewsFor = useChannelViews(chatId, container, messages);
  const composerGestures = useComposerGestures(textarea, () => {
    nearBottom.current = false;
  });

  const openMessage = history.openMessage;
  const focusMessage = useCallback(
    async (id: number, align?: "start") => {
      await openMessage(id);
      setFocusedMessage((current) => ({
        id,
        requestId: (current?.requestId ?? 0) + 1,
        align,
      }));
    },
    [openMessage],
  );

  const jumpToActivity = useCallback(
    async ({ messageId, reactionVersion, mention }: Omit<UnreadActivity, "count">) => {
      try {
        await focusMessage(messageId);
        if (reactionVersion !== undefined) {
          await readMessageReactions(chatId, messageId, reactionVersion);
        }
        if (mention) await readMessageMentions(chatId, messageId);
        if (mention || reactionVersion !== undefined)
          await cache.invalidateQueries({ queryKey: chatKeys.list(identity) });
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError"))
          toast.error(errorMessage(error));
      }
    },
    [cache, chatId, focusMessage, identity],
  );

  const startReply = useCallback(
    (message: Message, photoId?: string) => {
      if (cannotCompose) return;
      if (editing) cancelEdit();
      setReply({ message, photoId });
      const focus = () => textarea.current?.focus({ preventScroll: true });
      if (photoId) requestAnimationFrame(focus);
      else focus();
    },
    [cancelEdit, editing, cannotCompose],
  );

  const handlePhotoAction = useCallback(
    ({ action, message, photoId }: PhotoMessageAction) => {
      if (action === "reply") startReply(message, photoId);
      else if (action === "forward") setForwarding({ ids: [message.id], photoId });
      else void jumpToActivity({ messageId: message.id });
    },
    [jumpToActivity, startReply],
  );

  const photoAction = location.state?.photoAction as PhotoMessageAction | undefined;
  const handledPhotoAction = useRef<string>(undefined);
  useEffect(() => {
    if (
      !history.isSuccess ||
      history.opening ||
      !photoAction ||
      photoAction.message.chatId !== chatId ||
      handledPhotoAction.current === location.key
    )
      return;

    handledPhotoAction.current = location.key;
    handlePhotoAction(photoAction);
  }, [chatId, handlePhotoAction, history.isSuccess, history.opening, location.key, photoAction]);

  const activityTarget = location.state?.activityTarget as
    | Omit<UnreadActivity, "count">
    | undefined;
  const handledActivity = useRef<string>(undefined);
  useEffect(() => {
    if (
      !history.isSuccess ||
      history.opening ||
      !activityTarget ||
      handledActivity.current === location.key
    )
      return;

    handledActivity.current = location.key;
    void jumpToActivity(activityTarget);
  }, [
    activityTarget,
    history.isSuccess,
    history.opening,
    jumpToActivity,
    location.key,
  ]);

  const sourceMessageId = location.state?.savedSourceMessageId;
  const handledSource = useRef<string>(undefined);
  useEffect(() => {
    if (
      !history.isSuccess ||
      history.opening ||
      typeof sourceMessageId !== "number" ||
      handledSource.current === location.key
    )
      return;

    handledSource.current = location.key;
    void focusMessage(sourceMessageId).catch((error) => {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error(errorMessage(error));
    });
  }, [
    focusMessage,
    history.isSuccess,
    history.opening,
    location.key,
    sourceMessageId,
  ]);

  async function jumpToPin(id: number) {
    try {
      await focusMessage(id);
      setPinsOpen(false);
      requestAnimationFrame(() =>
        container.current?.focus({ preventScroll: true }),
      );
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function togglePin(messageId: number, pinned: boolean) {
    if (pendingPins.current.has(messageId)) return;
    pendingPins.current.add(messageId);
    try {
      await setMessagePin(chatId, messageId, !pinned);
      await refreshPins();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      pendingPins.current.delete(messageId);
    }
  }
  useEffect(() => {
    const element = textarea.current;
    if (!element) return;
    element.style.height = "0px";
    element.style.height = `${Math.min(element.scrollHeight, 144)}px`;
  }, [input, history.isPending]);
  useEffect(() => {
    const key = `beam-draft:${user?.id}:${chatId}`;
    if (editing) return;
    if (input) sessionStorage.setItem(key, input);
    else sessionStorage.removeItem(key);
  }, [input, chatId, user?.id, editing]);

  async function reactToMessage(message: Message, emoji: string) {
    if (!user || cannotReact || pendingReactions.current.has(message.id)) return;
    pendingReactions.current.add(message.id);
    const selected = message.reactions?.find(
      (reaction) => reaction.userId === user.id,
    )?.emoji;
    try {
      const update = await setMessageReaction(
        chatId,
        message.id,
        selected === emoji ? null : emoji,
      );
      cache.setQueryData<History>(chatKeys.history(identity, chatId), (old) =>
        applyReactionUpdate(old, update),
      );
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      pendingReactions.current.delete(message.id);
    }
  }

  const addPhotos = useCallback((files: File[]) => {
    if (!policy.data) return;
    try {
      if (photos.length + files.length > maxAlbumPhotos)
        throw new Error(`Choose up to ${maxAlbumPhotos} photos at a time.`);
      for (const photo of files) {
        validateUpload(photo, policy.data);
        if (!policy.data.imageMimeTypes.includes(photo.type))
          throw new Error(
            "Choose only photos for an album, or attach one video or audio file.",
          );
      }
      const added = files.map((file) => ({ file, key: photoKey.current++ }));
      setPhotos((current) => [...current, ...added]);
      setPhotoError("");
      setSendError("");
      if (!photos.length) {
        sourceDraft.current = input;
        setPhotoCaption(input);
        setGroupPhotos(true);
        setPhotoPreview(true);
      }
    } catch (error) {
      (photoPreview ? setPhotoError : setSendError)(errorMessage(error));
    }
  }, [input, photoPreview, photos.length, policy.data]);

  function removePhoto(photo: SelectedPhoto) {
    if (photo.uploaded) void discardFile(photo.uploaded.id).catch(() => {});
    setPhotos((current) => current.filter((item) => item.key !== photo.key));
    setPhotoError("");
    if (photos.length === 1) setPhotoPreview(false);
  }

  function cancelPhotoUpload(key: number) {
    const batch = photoBatch.current;
    const photo = batch?.photos.get(key);
    if (!batch || !photo || photo.sending) return;
    batch.photos.delete(key);
    if (batch.active?.key === key) batch.active.controller.abort();
    if (photo.uploaded) void discardFile(photo.uploaded.id).catch(() => {});
    setPhotos([...batch.photos.values()]);
  }

  function closePhotoPreview() {
    for (const photo of photos)
      if (photo.uploaded) void discardFile(photo.uploaded.id).catch(() => {});
    setPhotoPreview(false);
    setPhotos([]);
  }

  const chooseAttachment = useCallback((files: File[], kind: "media" | "document" | "music") => {
    const chosen = files[0];
    if (!chosen || !policy.data) return;
    if (
      kind === "media" &&
      (files.length > 1 || policy.data.imageMimeTypes.includes(chosen.type))
    ) {
      addPhotos(files);
      return;
    }
    try {
      if (kind === "document") {
        validateDocument(chosen, policy.data);
      } else {
        validateUpload(chosen, policy.data);
        const mime = chosen.type.split(";")[0];
        const allowed =
          kind === "music" ? policy.data.audioMimeTypes : policy.data.videoMimeTypes;
        if (!allowed.includes(mime))
          throw new Error(
            kind === "music" ? "Choose an audio file." : "Choose a photo or video.",
          );
      }
      if (uploaded) void discardFile(uploaded.id).catch(() => {});
      documentFile.current = kind === "document" ? chosen : undefined;
      setFile(chosen);
      setUploaded(undefined);
      setSendError("");
    } catch (error) {
      setSendError(errorMessage(error));
    }
  }, [addPhotos, policy.data, uploaded]);

  const attachTransferredFiles = useCallback((files: File[]) => {
    const first = files[0];
    const uploadPolicy = policy.data;
    if (!first || !uploadPolicy) return;
    if (files.every((file) => file.type.startsWith("image/"))) {
      setAttachmentsOpen(false);
      addPhotos(files);
      return;
    }
    if (photoPreview) {
      setPhotoError("Choose only photos for an album.");
      return;
    }
    if (files.length > 1) {
      setSendError("Attach one file at a time, or choose only photos for an album.");
      return;
    }
    const mime = first.type.split(";")[0];
    const kind = uploadPolicy.videoMimeTypes.includes(mime)
      ? "media"
      : uploadPolicy.audioMimeTypes.includes(mime)
        ? "music"
        : "document";
    setAttachmentsOpen(false);
    chooseAttachment(files, kind);
  }, [addPhotos, chooseAttachment, photoPreview, policy.data]);

  useChatFileInput(roomElement, textarea, !cannotCompose && !attachmentDisabled, attachTransferredFiles);

  async function uploadAttachment(
    file: File,
    caption: string,
    signal: AbortSignal,
  ) {
    if (!policy.data)
      throw new Error("Upload settings are unavailable. Please try again.");
    const document = file === documentFile.current;
    if (document) validateDocument(file, policy.data);
    else validateUpload(file, policy.data);
    const suffix = document
      ? "/document"
      : file.type.startsWith("audio/") && file !== recordedFile.current
        ? "/music"
        : "";
    setUploading({ file, caption });
    setProgress(0);
    try {
      const uploaded = await uploadFile<MediaFile>(
        `files/chats/${chatId}${suffix}`,
        file,
        signal,
        setProgress,
      );
      signal.throwIfAborted();
      return uploaded;
    } finally {
      setUploading(undefined);
    }
  }

  function showSentMessage() {
    if (history.data?.window) {
      setFocusedMessage(undefined);
      void history.returnToLatest();
    }
    scrollToBottom();
  }

  async function sendPhotos() {
    if (cannotCompose) return;
    if (!photos.length || pending || photoBatch.current || !room.connected)
      return;
    const request = new AbortController();
    const multiple = photos.length > 1;
    const batch: PhotoBatch = {
      photos: new Map(
        photos.map((photo) => [
          photo.key,
          { ...photo, progress: undefined, sending: false },
        ]),
      ),
    };
    photoBatch.current = batch;
    uploadController.current = request;
    setPending(true);
    setPhotoPreview(false);
    setUploadingPhotos(multiple);
    setPhotoError("");
    setSendError("");
    let caption = photoCaption;
    let photoReply = reply;
    let sent = false;
    const draft = sourceDraft.current;
    const refreshPhotos = () => setPhotos([...batch.photos.values()]);
    const updatePhoto = (key: number, update: Partial<SelectedPhoto>) => {
      const current = batch.photos.get(key);
      if (!current) return;
      batch.photos.set(key, { ...current, ...update });
      refreshPhotos();
    };
    const clearSentCaption = () => {
      setInput((current) => (current === draft ? "" : current));
      setPhotoCaption("");
      if (reply)
        setReply((current) =>
          current?.message.id === reply.message.id && current.photoId === reply.photoId
            ? undefined
            : current,
        );
    };
    const releaseSocket = holdSocketForOperation();
    try {
      scrollToBottom();
      refreshPhotos();
      for (const { key } of photos) {
        request.signal.throwIfAborted();
        const photo = batch.photos.get(key);
        if (!photo) continue;
        let uploaded = photo.uploaded;
        if (!uploaded && multiple) {
          const controller = new AbortController();
          batch.active = { key, controller };
          updatePhoto(key, { progress: 0 });
          try {
            uploaded = await uploadFile<MediaFile>(
              `files/chats/${chatId}`,
              photo.file,
              controller.signal,
              (progress) => {
                if (!controller.signal.aborted) updatePhoto(key, { progress });
              },
            );
          } catch (error) {
            if (controller.signal.aborted && !request.signal.aborted) continue;
            throw error;
          } finally {
            batch.active = undefined;
          }
          if (controller.signal.aborted) {
            void discardFile(uploaded.id).catch(() => {});
            continue;
          }
        }
        uploaded ??= await uploadAttachment(
          photo.file,
          caption,
          request.signal,
        );
        updatePhoto(key, { uploaded });
        if (!groupPhotos) {
          updatePhoto(key, { sending: true });
          await sendWithReply(caption, uploaded.id, photoReply);
          if (!sent) clearSentCaption();
          sent = true;
          batch.photos.delete(key);
          refreshPhotos();
          caption = "";
          photoReply = undefined;
        }
      }
      if (groupPhotos && batch.photos.size) {
        request.signal.throwIfAborted();
        const ids: string[] = [];
        for (const photo of batch.photos.values()) {
          if (photo.uploaded) ids.push(photo.uploaded.id);
          batch.photos.set(photo.key, { ...photo, sending: true });
        }
        refreshPhotos();
        await sendWithReply(caption, ids.length === 1 ? ids[0] : ids, photoReply);
        sent = true;
        batch.photos.clear();
        refreshPhotos();
        clearSentCaption();
      }
    } catch (error) {
      if (!request.signal.aborted) setPhotoError(errorMessage(error));
    } finally {
      releaseSocket();
      photoBatch.current = null;
      if (sent && !request.signal.aborted) showSentMessage();
      setUploadingPhotos(false);
      setPending(false);
      if (batch.photos.size) setPhotoPreview(true);
    }
  }

  function sendWithReply(
    content: string,
    attachment: string | string[] | undefined,
    target: typeof reply,
  ) {
    if (target?.photoId)
      return room.send(content, attachment, target.message.id, target.photoId);
    return room.send(content, attachment, target?.message.id);
  }

  async function sendAnimation(source: string | { file: File; kind: AnimationKind }) {
    if (cannotCompose || pending || editing || voice.active || !room.connected) return;
    setPending(true);
    setSendError("");
    setEmojiOpen(false);
    const request = new AbortController();
    uploadController.current = request;
    const releaseSocket = holdSocketForOperation();
    try {
      let id: string;
      if (typeof source === "string") {
        id = source;
      } else {
        setUploadingAnimation(true);
        const uploaded = await uploadAnimation(source.file, source.kind, request.signal);
        id = uploaded.id;
        if (request.signal.aborted) return;
      }
      await room.send("", undefined, reply?.message.id, reply?.photoId, id);
      setReply((current) => current === reply ? undefined : current);
      showSentMessage();
    } catch (error) {
      if (!request.signal.aborted) setSendError(errorMessage(error));
    } finally {
      releaseSocket();
      if (uploadController.current === request) uploadController.current = null;
      setUploadingAnimation(false);
      setPending(false);
    }
  }

  async function changeSavedAnimation(label: string, action: () => Promise<unknown>, hiddenId?: string) {
    try {
      await action();
      const queryKeys = [animationLibraryKey(identity), animationCatalogKey(identity)];
      if (hiddenId) await Promise.all(queryKeys.map((queryKey) => cache.cancelQueries({ queryKey })));
      for (const queryKey of queryKeys) {
        if (hiddenId) {
          cache.setQueryData<ChatAnimation[]>(queryKey, (items) => items?.filter(({ id }) => id !== hiddenId));
        }
        void cache.invalidateQueries({ queryKey });
      }
      toast.success(label);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function submit() {
    if (cannotCompose) return;
    if (
      (!input.trim() && !file && !uploaded && !editing?.attachments?.length) ||
      pending ||
      voice.active ||
      !room.connected
    )
      return;
    const text = input;
    setPending(true);
    setSendError("");
    const releaseSocket = holdSocketForOperation();
    try {
      if (editing) {
        const updated = await editMessage(chatId, editing.id, text);
        cache.setQueryData<History>(
          chatKeys.history(identity, chatId),
          (old) =>
            old
              ? {
                  ...old,
                  messages: old.messages.map((m) =>
                    m.id === updated.id
                      ? keepLatestReactions(updated, m)
                      : m.replyToId === updated.id
                        ? { ...m, replyTo: updated }
                        : m,
                  ),
                }
              : old,
        );
        cancelEdit();
        if (updated.pinnedAt) void refreshPins();
        void cache.invalidateQueries({ queryKey: chatKeys.list(identity) });
        return;
      }
      let attachment = uploaded;
      const request = new AbortController();
      uploadController.current = request;
      if (file && !attachment) {
        scrollToBottom();
        attachment = await uploadAttachment(file, text, request.signal);
        setUploaded(attachment);
      }
      if (request.signal.aborted) return;
      if (reply) await sendWithReply(text, attachment?.id, reply);
      else await room.send(text, attachment?.id);
      setReply((current) =>
        current?.message.id === reply?.message.id && current?.photoId === reply?.photoId
          ? undefined
          : current,
      );
      setFile(undefined);
      setUploaded(undefined);
      setInput((current) => (current === text ? "" : current));
      showSentMessage();
    } catch (error) {
      if (!uploadController.current?.signal.aborted)
        setSendError(errorMessage(error));
    } finally {
      releaseSocket();
      setPending(false);
    }
  }
  const attachmentOptions = [
    {
      kind: "media",
      label: "Photo or video",
      icon: Image,
      picker: mediaPicker,
      accept: [...(policy.data?.imageMimeTypes ?? []), ...(policy.data?.videoMimeTypes ?? [])],
    },
    {
      kind: "document",
      label: "Document",
      icon: FileText,
      picker: documentPicker,
      accept: policy.data?.documentExtensions ?? [],
    },
    {
      kind: "location",
      label: "Location",
      icon: MapPin,
    },
    {
      kind: "music",
      label: "Music",
      icon: Music,
      picker: musicPicker,
      accept: policy.data?.audioMimeTypes ?? [],
    },
  ] as const;
  const latestPin = pins.data?.[0];
  const canSendLocation = !cannotCompose && !room.peerBlocked && room.connected && !editing && !voice.active;
  async function sendLocation(point: Point) {
    if (!canSendLocation || pending) return;
    setPending(true);
    const release = holdSocketForOperation();
    try {
      await sendWithReply(locationMessage(point), undefined, reply);
      setReply(current => current === reply ? undefined : current);
      closeLocation();
      showSentMessage();
    } finally {
      release();
      setPending(false);
    }
  }
  const pinnedIds = new Set(pins.data?.map((message) => message.id));
  return (
    <div ref={roomElement} className="relative flex min-h-0 flex-1 overflow-hidden">
      <section
        className={`min-h-0 min-w-0 flex-1 flex-col overflow-hidden chat-scene ${pinsOpen ? "hidden" : "flex"}`}
        aria-label="Chat room"
      >
        {latestPin && (
          <PinnedMessageBar
            message={latestPin}
            busy={history.navigating}
            listTrigger={pinListTrigger}
            onJump={(id) => void jumpToPin(id)}
            onOpen={() => {
              search.setOpen(false);
              setPinsOpen(true);
            }}
          />
        )}
        {!!selected.length && (
          <div
            className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-2"
            aria-label="Selected message actions"
          >
            <span className="mr-auto text-sm">{selected.length} selected</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setForwarding({ ids: selected })}
            >
              <Forward className="size-4" />
              Forward
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDeletion({ ids: selected })}
            >
              <Trash2 className="size-4" />
              Delete
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelected([])}>
              Cancel
            </Button>
          </div>
        )}
        {history.data?.window && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card/80 px-4 py-2 text-xs text-muted-foreground">
            <span>Viewing message history</span>
            <Button
              variant="ghost"
              size="sm"
              disabled={history.navigating}
              onClick={() => {
                setFocusedMessage(undefined);
                nearBottom.current = true;
                void history.returnToLatest();
              }}
            >
              Back to latest messages
            </Button>
          </div>
        )}
        {history.navigating && (
          <ChatMessageSkeleton message="Opening conversation…" />
        )}
        {!!history.navigationError && (
          <p role="alert" className="px-4 py-2 text-xs text-destructive">
            {errorMessage(history.navigationError)}
          </p>
        )}
        {!room.connected && (
          <p role="status" className="bg-muted px-4 py-2 text-center text-sm">
            Live updates are paused. Your draft is saved on this device.
          </p>
        )}
        <div className="relative flex min-h-0 flex-1 flex-col">
          {!!messages?.length && (
            <ChatDateNavigation
              chatId={chatId}
              day={visibleDay || localDateKey(messages.at(-1)!.createdAt)}
              disabled={history.navigating}
              visible={scrolling}
              onSelect={(id) => focusMessage(id, "start")}
            />
          )}
          <div
            ref={container}
            onScroll={handleScroll}
            {...composerGestures}
            tabIndex={0}
            className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain overflow-x-hidden px-3 py-4 sm:px-6 [overflow-anchor:none]"
            role="log"
            aria-label="Messages"
            aria-live="polite"
          >
            <div ref={content}>
              {history.loadingOlder ? (
                <ChatMessageSkeleton message="Loading earlier messages…" />
              ) : (history.data?.window?.beforeId ??
                history.data?.olderCursor ??
                history.data?.nextPage) ? (
                <div className="flex flex-col items-center gap-1 py-2">
                  {!!history.olderError && (
                    <p
                      role="alert"
                      className="text-center text-xs text-muted-foreground"
                    >
                      Could not load earlier messages.{" "}
                      {errorMessage(history.olderError)}
                    </p>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={
                      history.isFetching ||
                      history.navigating ||
                      history.loadingNewer
                    }
                    onClick={() => void history.loadOlder()}
                  >
                    {history.olderError ? "Try again" : "Load earlier messages"}
                  </Button>
                </div>
              ) : null}
              {messages?.length === 0 && (
                <p className="py-12 text-center text-muted-foreground">
                  Start the conversation with a message.
                </p>
              )}
              {messages?.map((message, index) => {
                const day = localDateKey(message.createdAt);
                const separator =
                  index === 0 ||
                  localDateKey(messages[index - 1].createdAt) !== day ? (
                    <DaySeparator day={day} />
                  ) : null;
                const pickReaction = (emoji: string) =>
                  void reactToMessage(message, emoji);
                const ownReaction = message.reactions?.find(
                  (reaction) => reaction.userId === user?.id,
                )?.emoji;
                const activity = renderMessageActivity({
                  message,
                  day,
                  prefetch: index === Math.min(9, messages.length - 1) ? prefetch : undefined,
                  onReact: cannotReact ? undefined : pickReaction,
                  channel,
                  ownReaction,
                });
                if (activity)
                  return (
                    <Fragment key={message.id}>
                      {separator}
                      {activity}
                    </Fragment>
                  );
                const own = message.senderId === user?.id;
                const sharedPoint = readLocation(message.content);
                const alignRight = own && !channel;
                const sender = own
                  ? user
                  : (message.sender ??
                    history.data?.users.find(
                      (participant) => participant.userId === message.senderId,
                    )?.user);
                const layout = messageLayout?.({
                  message,
                  previous: messages[index - 1],
                  next: messages[index + 1],
                  firstUnread,
                  day,
                  own,
                  sender,
                });
                const photos =
                  message.attachments?.filter(
                    (file) => file.kind === "IMAGE",
                  ) ?? [];
                const originalMessage = message.savedFrom;
                const animation = getMessageAnimation(message);
                const isGif = animation?.kind === "gif";
                const hasMetadataOverlay = isGif || !!sharedPoint;
                const isSavedAnimation = savedAnimations.data?.some(({ id }) => id === message.customAnimationId);
                const animationLabel = isGif ? "GIF" : "sticker";
                const bubbleStyle = animation || sharedPoint
                  ? animation?.kind === "sticker" ? "p-1" : ""
                  : `shadow-sm ${alignRight ? "message-own" : "message-incoming"} ${photos.length ? "px-1 py-1 [&>*:not([data-photo-grid])]:mx-2" : "px-4 py-3"}`;
                const metadata = (
                  <>
                    {message.editedAt && <span>edited</span>}
                    <ChannelViewCount count={viewsFor(message)} />
                    <time dateTime={message.createdAt}>
                      {formatMessageTime(message.createdAt)}
                    </time>
                    {own && showMessageReaders && <MessageReaders message={message} compact />}
                  </>
                );
                const pinned = pins.data
                  ? pinnedIds.has(message.id)
                  : !!message.pinnedAt;
                return (
                  <Fragment key={message.id}>
                    {separator}
                    {message.id === firstUnread && (
                      <p
                        data-unread-for={message.id}
                        className="my-4 border-t pt-2 text-center text-xs text-muted-foreground"
                      >
                        Unread messages
                      </p>
                    )}
                    <div
                      data-message-id={message.id}
                      data-message-day={day}
                      className={
                        sourceMessageId === message.id &&
                        focusedMessage?.id === message.id
                          ? "rounded-xl outline outline-primary/35"
                          : undefined
                      }
                      ref={
                        index === Math.min(9, messages.length - 1)
                          ? prefetch
                          : undefined
                      }
                    >
                      <div
                        className={`${layout?.continues ? "mb-0.5" : "mb-4"} flex ${selected.length ? "pl-8" : ""} ${alignRight ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`flex max-w-[88%] items-end gap-2 sm:max-w-[75%] ${alignRight ? "flex-row-reverse" : ""}`}
                        >
                          {layout ? layout.avatar : (
                            <IdentityAvatar
                              avatarId={sender?.profile?.avatarId}
                              name={displayName(sender)}
                              deleted={!!sender?.deletedAt}
                              className="hidden size-7 text-[10px] sm:inline-flex"
                            />
                          )}
                          <div
                            className={`flex min-w-0 flex-col gap-1 ${alignRight ? "items-end" : "items-start"}`}
                          >
                            {layout?.senderName && (
                              <span className="text-xs font-semibold text-brand">
                                {layout.senderName}
                              </span>
                            )}
                            <MessageInteraction
                              message={message}
                              own={own}
                              canDelete
                              showReaders={own && showMessageReaders}
                              selecting={selected.length > 0}
                              selected={selected.includes(message.id)}
                              onToggle={() => toggleSelected(message.id)}
                              onReply={cannotCompose ? undefined : () => startReply(message)}
                              onEdit={cannotCompose || sharedPoint || message.animationId || message.customAnimationId ? undefined : () => {
                                if (!editing) savedDraft.current = input;
                                setReply(undefined);
                                setEditing(message);
                                setInput(message.content);
                                textarea.current?.focus({
                                  preventScroll: true,
                                });
                              }}
                              onDelete={(anchor) => setDeletion({ ids: [message.id], anchor })}
                              onForward={() => setForwarding({ ids: [message.id] })}
                              pinned={pinned}
                              onPin={readOnly ? undefined : () => void togglePin(message.id, pinned)}
                              animationAction={animation?.source === "custom" ? {
                                label: isSavedAnimation ? `Remove saved ${animationLabel}` : `Save ${animationLabel}`,
                                run: () => void changeSavedAnimation(
                                  isSavedAnimation ? `Removed from saved ${animationLabel}s` : `Saved to your ${animationLabel}s`,
                                  () => isSavedAnimation ? removeSavedAnimation(animation.id) : saveAnimation(message.id),
                                ),
                              } : undefined}
                              onReact={cannotReact ? undefined : pickReaction}
                              ownReaction={ownReaction}
                            >
                              <div
                                className={`message-bubble flex flex-col gap-2 rounded-2xl text-sm leading-6 ${bubbleStyle} ${photos.length > 1 ? "w-[min(24.5rem,calc(70vw+0.5rem))] max-w-full" : ""}`}
                              >
                                {message.forwarded && (
                                  <span className="flex items-center gap-1 text-xs text-brand">
                                    <Forward className="size-3" />
                                    {message.forwardedFrom
                                      ? renderForwardedSender(message.forwardedFrom)
                                      : "Forwarded"}
                                  </span>
                                )}
                                {message.replyTo && (
                                  <button
                                    type="button"
                                    className="max-w-full rounded-md border-l-4 border-primary bg-primary/10 px-2 py-1 text-left text-xs"
                                    onClick={async () => {
                                      try {
                                        await focusMessage(message.replyTo!.id);
                                      } catch (error) {
                                        toast.error(errorMessage(error));
                                      }
                                    }}
                                  >
                                    {message.replyToPhotoId && (
                                      <ReplyPhotoThumbnail
                                        photoId={message.replyToPhotoId}
                                        expired={message.replyTo.attachments?.some((file) => file.id === message.replyToPhotoId && !!file.expiredAt)}
                                      />
                                    )}
                                    <span className="block font-semibold text-brand">
                                      {displayName(message.replyTo.sender)}
                                    </span>
                                    <span
                                      className="line-clamp-2 max-w-64 whitespace-pre-wrap break-words [overflow-wrap:anywhere]"
                                      dir="auto"
                                    >
                                      <AppleEmojiText text={message.replyToPhotoId ? "Photo" : messageSummary(message.replyTo)} />
                                    </span>
                                  </button>
                                )}
                                <MessagePhotos
                                  photos={photos}
                                  open={(index, trigger) =>
                                    setGallery({ message, photos, index, trigger })
                                  }
                                />
                                <MessageAttachmentList
                                  files={message.attachments?.filter((file) => file.kind !== "IMAGE")}
                                >
                                  {(attachment) =>
                                    attachment.kind === "AUDIO" ? (
                                      <VoiceMessage
                                        key={attachment.id}
                                        file={attachment}
                                        messageId={message.id}
                                        sender={displayName(sender)}
                                      />
                                    ) : attachment.kind === "MUSIC" ? (
                                      <MusicMessage
                                        key={attachment.id}
                                        file={attachment}
                                        chatId={message.chatId}
                                      />
                                    ) : (
                                      <Media key={attachment.id} file={attachment} />
                                    )
                                  }
                                </MessageAttachmentList>
                                {animation ? (
                                  <ChatAnimationVideo animation={animation} overlay={isGif ? metadata : undefined} />
                                ) : sharedPoint ? (
                                  <LocationCard point={sharedPoint} overlay={metadata}
                                    open={() => setLocationSheet({ target: sharedPoint, open: true })} />
                                ) : !!message.content && (
                                  <span
                                    className="min-w-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere]"
                                    dir="auto"
                                  >
                                    <MessageText message={message} currentUserId={user?.id} selecting={selected.length > 0} />
                                  </span>
                                )}
                                {(!hasMetadataOverlay || !!message.reactions?.length) && (
                                  <div className="flex items-end gap-2">
                                    <ReactionChips
                                      reactions={message.reactions}
                                      selected={ownReaction}
                                      selecting={selected.length > 0}
                                      onPick={cannotReact ? undefined : pickReaction}
                                    />
                                    {!hasMetadataOverlay && (
                                      <div className="ml-auto flex shrink-0 items-center gap-1 text-[10px] leading-4 whitespace-nowrap text-muted-foreground">
                                        {metadata}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </MessageInteraction>
                          </div>
                          {onOpenOriginalMessage && originalMessage && !selected.length && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="icon"
                              className="size-9 shrink-0 rounded-full"
                              title="Go to original message"
                              aria-label="Go to original message"
                              onClick={() => onOpenOriginalMessage(originalMessage, focusMessage)}
                            >
                              <ArrowUpRight />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </Fragment>
                );
              })}
              {history.loadingNewer ? (
                <ChatMessageSkeleton message="Loading newer messages…" />
              ) : history.data?.window?.afterId ? (
                <div className="py-3 text-center">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={history.navigating || history.loadingOlder}
                    onClick={() => void history.loadNewer()}
                  >
                    Load newer messages
                  </Button>
                </div>
              ) : null}
              {uploading && (
                <UploadingMedia
                  file={uploading.file}
                  compact={
                    uploading.file === documentFile.current ||
                    (uploading.file !== recordedFile.current &&
                      uploading.file.type.startsWith("audio/"))
                  }
                  caption={uploading.caption}
                  progress={progress}
                  cancel={() => uploadController.current?.abort()}
                />
              )}
              {uploadingPhotos && photos.length > 0 && (
                <UploadingPhotos
                  photos={photos}
                  caption={photoCaption}
                  cancel={cancelPhotoUpload}
                />
              )}
              <div ref={bottom} />
            </div>
          </div>
          <div className="pointer-events-none absolute right-4 bottom-4 z-10 flex flex-col items-center gap-5 sm:right-6">
            {([
              [attention?.reactions, Heart, "unread reactions"],
              [attention?.replies, MessageSquareReply, "unread replies"],
              [attention?.mentions, AtSign, "unread mentions"],
            ] as const).map(([activity, Icon, label]) =>
              activity && (
                <Button
                  key={label}
                  type="button"
                  variant="secondary"
                  size="icon"
                  aria-label={`Go to ${label} (${activity.count})`}
                  title={`Go to ${label}`}
                  className={`pointer-events-auto relative size-12 rounded-full border border-border bg-card shadow-lg ${label === "unread mentions" ? "text-teal-800 dark:text-teal-300" : "text-brand"}`}
                  disabled={history.navigating}
                  onClick={() => void jumpToActivity({ ...activity, mention: label === "unread mentions" ? true : undefined })}
                >
                  <Icon className="size-6" />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-2 left-1/2 min-w-6 -translate-x-1/2 rounded-full border border-card bg-primary px-1.5 py-0.5 text-xs font-bold leading-4 text-primary-foreground tabular-nums"
                  >
                    {activity.count}
                  </span>
                </Button>
              ),
            )}
            {(!atBottom ||
              !!history.data?.window?.afterId ||
              unreadCount > 0) && (
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label="Go to latest messages"
                aria-description={
                  unreadCount > 0 ? `${unreadCount} unread messages` : undefined
                }
                title="Go to latest messages"
                className="pointer-events-auto relative size-12 animate-in rounded-full border border-border bg-card text-brand shadow-lg fade-in zoom-in-90 duration-150 motion-reduce:animate-none"
                disabled={history.navigating}
                onClick={async () => {
                  setFocusedMessage(undefined);
                  if (history.data?.window) {
                    nearBottom.current = true;
                    await history.returnToLatest();
                  }
                  scrollToBottom();
                }}
              >
                <ChevronDown className="size-6" />
                {unreadCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-2 left-1/2 min-w-6 -translate-x-1/2 rounded-full border border-card bg-primary px-1.5 py-0.5 text-xs font-bold leading-4 text-primary-foreground tabular-nums"
                  >
                    {unreadCount}
                  </span>
                )}
              </Button>
            )}
          </div>
        </div>
        {cannotCompose && (
          <p role="status" className="shrink-0 border-t border-border bg-card/90 px-3 py-3 pb-[max(.75rem,var(--chat-safe-bottom,env(safe-area-inset-bottom)))] text-center text-sm text-muted-foreground">
            {composerNotice ?? "This conversation is read-only."}
          </p>
        )}
        <form
          hidden={cannotCompose}
          className="relative max-h-[60%] shrink-0 overflow-y-auto overscroll-y-contain border-t border-border bg-card/90 p-3 pb-[max(.75rem,var(--chat-safe-bottom,env(safe-area-inset-bottom)))]"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {(reply || editing) && (
            <div
              aria-label={editing ? "Edit preview" : "Reply preview"}
              className="mb-2 flex animate-in items-center gap-3 border-b border-border px-1 py-2 text-sm fade-in slide-in-from-bottom-1 duration-150 motion-reduce:animate-none"
            >
              {editing ? (
                <Pencil className="size-4 shrink-0 text-brand" />
              ) : (
                <Reply className="size-4 shrink-0 text-brand" />
              )}
              {reply?.photoId && <ReplyPhotoThumbnail photoId={reply.photoId} />}
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-brand">
                  {editing
                    ? "Edit message"
                    : `Reply to ${displayName(reply?.message.sender)}`}
                </p>
                <p
                  className="line-clamp-2 whitespace-pre-wrap break-words text-sm leading-5 [overflow-wrap:anywhere]"
                  dir="auto"
                >
                  <AppleEmojiText text={reply?.photoId ? "Photo" : messageSummary((editing || reply?.message)!)} />
                </p>
              </div>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={editing ? "Cancel editing" : "Cancel reply"}
                disabled={pending}
                onClick={() => (editing ? cancelEdit() : setReply(undefined))}
              >
                <X />
              </Button>
            </div>
          )}
          {(file || uploaded) && !uploading && (
            <div className="mb-3 flex items-start gap-3 rounded-xl border border-border p-3">
              <div className="min-w-0 flex-1">
                {file ? (
                  file === documentFile.current ? <FileText /> : <LocalPreview file={file} />
                ) : (
                  uploaded && <Media file={uploaded} />
                )}
                {file !== documentFile.current && file?.type.startsWith("audio/") && (
                  <p className="mt-2 text-sm">
                    {file === recordedFile.current
                      ? "Listen to your voice message, then send or discard it."
                      : "Music"}
                  </p>
                )}
                <p className="mt-1 truncate text-xs">
                  {file?.name || "Attachment ready"}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={pending}
                aria-label="Remove attachment"
                onClick={() => {
                  if (uploaded) void discardFile(uploaded.id).catch(() => {});
                  setFile(undefined);
                  setUploaded(undefined);
                }}
              >
                <X />
              </Button>
            </div>
          )}
          {attachmentOptions.filter(option => option.kind !== "location").map(({ kind, label, picker, accept }) => (
            <input
              key={kind}
              ref={picker}
              type="file"
              hidden
              aria-label={`Choose chat ${label.toLowerCase()}`}
              multiple={kind === "media"}
              accept={accept.join(",")}
              disabled={attachmentDisabled || !accept.length}
              onChange={(event) => {
                const files = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = "";
                chooseAttachment(files, kind);
              }}
            />
          ))}
          {voice.active && (
            <div
              role="status"
              className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm"
            >
              <span className="flex items-center gap-2">
                <Mic className="size-4 animate-pulse text-destructive" />
                {voice.status === "requesting"
                  ? "Allow microphone access, then hold again if released."
                  : voice.status === "stopping"
                    ? "Preparing voice preview…"
                    : `Recording ${Math.floor(voice.seconds / 60)}:${String(voice.seconds % 60).padStart(2, "0")} · Release to preview`}
              </span>
              <Button type="button" variant="ghost" onClick={voice.cancel}>
                Cancel recording
              </Button>
            </div>
          )}
          <label htmlFor="message-input" className="sr-only">
            Message
          </label>
          <div className="flex items-end gap-2">
            <Popover open={!cannotCompose && attachmentsOpen} onOpenChange={setAttachmentsOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0 rounded-full border border-input bg-background/80 text-brand"
                  aria-label="Attach to message"
                  disabled={pending || voice.active || !!editing}
                >
                  <Paperclip />
                </Button>
              </PopoverTrigger>
              <PopoverContent side="top" align="start" className="w-44 p-1" aria-label="Attachments">
                {attachmentOptions.map(({ icon: Icon, ...option }) => (
                  <Button
                    key={option.kind}
                    type="button"
                    variant="ghost"
                    disabled={option.kind !== "location" && (attachmentDisabled || !option.accept.length)}
                    className="w-full justify-start gap-3 px-3"
                    onClick={() => {
                      if (option.kind === "location") setLocationSheet({ target: "compose", open: true });
                      else option.picker.current?.click();
                      setAttachmentsOpen(false);
                    }}
                  >
                    <Icon />
                    {option.label}
                  </Button>
                ))}
              </PopoverContent>
            </Popover>
            <div className="field-surface flex min-w-0 flex-1 items-end rounded-md pr-1 shadow-inner">
              <Popover open={!cannotCompose && mentionPicker.open} onOpenChange={(open) => {
                if (!open) mentionPicker.close();
              }}>
                <PopoverAnchor asChild>
                  <div className="relative min-w-0 flex-1">
                    {showComposerEmoji && (
                      <div
                        ref={composerMirror}
                        aria-hidden="true"
                        dir="auto"
                        className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap px-4 py-2.5 text-base [overflow-wrap:break-word]"
                      >
                        <AppleEmojiText text={input + "\n"} matchNativeWidth />
                      </div>
                    )}
                    <textarea
                      {...mentionPicker.inputProps}
                      ref={mountComposer}
                      id="message-input"
                      rows={1}
                      maxLength={10000}
                      aria-busy={pending}
                      disabled={voice.active}
                      className={`relative block min-h-11 max-h-36 w-full resize-none bg-transparent px-4 py-2.5 text-base outline-none placeholder:text-muted-foreground ${showComposerEmoji ? "text-transparent caret-foreground selection:bg-primary/45" : ""}`}
                      dir="auto"
                      value={input}
                      onChange={(event) => {
                        setInput(event.target.value);
                        mentionPicker.track(event.currentTarget);
                      }}
                      onSelect={(event) => mentionPicker.track(event.currentTarget)}
                      onBlur={mentionPicker.close}
                      onCompositionStart={() => setComposing(true)}
                      onCompositionEnd={() => setComposing(false)}
                      onScroll={(event) => {
                        if (composerMirror.current) composerMirror.current.scrollTop = event.currentTarget.scrollTop;
                      }}
                      onKeyDown={(event) => {
                        if (mentionPicker.onKeyDown(event)) return;
                        if (
                          event.key === "Enter" &&
                          !event.shiftKey &&
                          !window.matchMedia("(pointer: coarse)").matches &&
                          !event.nativeEvent.isComposing
                        ) {
                          event.preventDefault();
                          void submit();
                        }
                      }}
                      placeholder={composerPlaceholder}
                    />
                  </div>
                </PopoverAnchor>
                {mentionPicker.popup}
              </Popover>
              <Popover open={!cannotCompose && emojiOpen} onOpenChange={setEmojiOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-10 shrink-0 rounded-full text-brand"
                    aria-label="Choose emoji, sticker or GIF"
                    disabled={pending || voice.active}
                  >
                    <Smile />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  side="top"
                  align="end"
                  className="w-[min(24rem,calc(100vw-24px))] overflow-hidden rounded-xl p-0"
                  onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    textarea.current?.focus({ preventScroll: true });
                  }}
                >
                  <Suspense
                    fallback={
                      <p role="status" className="p-4">
                        Loading picker…
                      </p>
                    }
                  >
                    {emojiOpen && (
                      <EmojiPicker
                        animationDisabled={!!editing || pending || !room.connected}
                        onSendAnimation={(id) => void sendAnimation(id)}
                        onUpload={(file, kind) => void sendAnimation({ file, kind })}
                        saved={savedAnimations.data ?? []}
                        savedError={savedAnimations.isError}
                        reloadSaved={() => void savedAnimations.refetch()}
                        published={animationCatalog.data ?? []}
                        catalogError={animationCatalog.isError}
                        reloadCatalog={() => void animationCatalog.refetch()}
                        onHidePublished={(animation) => void changeSavedAnimation(
                          animation.kind === "sticker" ? "Sticker hidden from your picker" : "GIF hidden from your picker",
                          () => hidePublishedAnimation(animation.id),
                          animation.id,
                        )}
                        onRemoveSaved={(animation) => void changeSavedAnimation(
                          animation.kind === "sticker" ? "Removed from saved stickers" : "Removed from saved GIFs",
                          () => removeSavedAnimation(animation.id),
                        )}
                        onSelect={(emoji) => {
                          const element = textarea.current;
                          const start = element?.selectionStart ?? input.length;
                          const end = element?.selectionEnd ?? input.length;
                          const next =
                            input.slice(0, start) + emoji + input.slice(end);
                          if (next.length > 10000) return;
                          const caret = start + emoji.length;
                          flushSync(() => setInput(next));
                          element?.setSelectionRange(caret, caret);
                        }}
                      />
                    )}
                  </Suspense>
                </PopoverContent>
              </Popover>
            </div>
            {hasMessage || editing ? (
              <Button
                type="submit"
                onPointerDown={(event) => {
                  if (document.activeElement === textarea.current)
                    event.preventDefault();
                }}
                size="icon"
                className="brand-cta size-11 shrink-0 rounded-full"
                aria-label={editing ? "Save edited message" : "Send message"}
                disabled={pending || voice.active || !room.connected}
              >
                {pending ? (
                  <span className="animate-pulse text-xs">…</span>
                ) : (
                  <SendIcon />
                )}
              </Button>
            ) : (
              <Button
                type="button"
                size="icon"
                className="brand-cta size-11 shrink-0 touch-none select-none rounded-full"
                aria-label="Hold to record voice message"
                title="Hold to record, release to preview"
                aria-pressed={voice.active}
                disabled={
                  pending || !room.connected || !policy.data?.audioMimeTypes
                }
                onContextMenu={(event) => event.preventDefault()}
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.preventDefault();
                  event.currentTarget.setPointerCapture?.(event.pointerId);
                  setEmojiOpen(false);
                  setSendError("");
                  void voice.start();
                }}
                onPointerUp={voice.stop}
                onPointerCancel={voice.cancel}
                onLostPointerCapture={voice.stop}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && !event.defaultPrevented && voice.active) {
                    event.preventDefault();
                    voice.cancel();
                  }
                  if (
                    (event.key === " " || event.key === "Enter") &&
                    !event.repeat
                  ) {
                    event.preventDefault();
                    setSendError("");
                    void voice.start();
                  }
                }}
                onKeyUp={(event) => {
                  if (event.key === " " || event.key === "Enter") {
                    event.preventDefault();
                    voice.stop();
                  }
                }}
              >
                <Mic />
              </Button>
            )}
          </div>
          <p className="mt-2 hidden text-xs text-muted-foreground sm:block">
            {policy.data
              ? "Photos and videos · Hold mic to record voice"
              : "Loading upload settings…"}
          </p>
          {policy.isError && (
            <Button
              type="button"
              variant="link"
              onClick={() => void policy.refetch()}
            >
              Retry upload settings
            </Button>
          )}
          {uploadingAnimation && (
            <p role="status" className="mt-1 px-2 text-sm text-muted-foreground">Uploading animation…</p>
          )}
          {sendError && (
            <p role="alert" className="px-1 pt-2 text-sm text-destructive">
              {sendError}
            </p>
          )}
        </form>
      </section>
      {locationSheet && <Suspense fallback={<div role="status" className="absolute inset-x-0 bottom-0 z-50 bg-card p-4">Opening map…</div>}>
        <LocationSheet open={locationSheet.open} shared={locationSheet.target === "compose" ? undefined : locationSheet.target}
          avatarId={user?.profile?.avatarId} busy={pending} canSend={canSendLocation}
          close={closeLocation} send={sendLocation} />
      </Suspense>}
      {!cannotCompose && photoPreview && photos.length > 0 && (
        <PhotoPreview
          photos={photos}
          mimeTypes={policy.data?.imageMimeTypes ?? []}
          grouped={groupPhotos}
          caption={photoCaption}
          error={photoError}
          connected={room.connected}
          onGroup={setGroupPhotos}
          onCaption={setPhotoCaption}
          onAdd={addPhotos}
          onRemove={(key) => {
            const photo = photos.find((item) => item.key === key);
            if (photo) removePhoto(photo);
          }}
          onClose={closePhotoPreview}
          onSend={() => void sendPhotos()}
        />
      )}
      {gallery && (
        <PhotoGallery
          photos={gallery.photos.map((photo) =>
            messages?.find(({ id }) => id === gallery.message.id)?.attachments?.find(({ id }) => id === photo.id) ?? photo,
          )}
          initialIndex={gallery.index}
          canReply={!cannotCompose}
          trigger={gallery.trigger}
          onClose={() => setGallery(undefined)}
          onAction={(action, file) =>
            handlePhotoAction({ action, message: gallery.message, photoId: file.id })
          }
        />
      )}
      {deletion && (
        <DeleteOptions
          variant={deletion.anchor ? "single" : "selection"}
          anchor={deletion.anchor}
          title={deletion.ids.length === 1
            ? "Delete message"
            : `Delete ${deletion.ids.length} messages`}
          description={deletionOptions.description}
          avatar={deletionOptions.avatar && !deletion.anchor && (
            <IdentityAvatar
              {...deletionOptions.avatar}
              className="size-14"
            />
          )}
          everyoneLabel={deletionOptions.everyoneLabel?.(deletion.ids)}
          onClose={() => setDeletion(undefined)}
          onConfirm={async (scope) => {
            const deleting = deletion.ids;
            await deleteMessages(chatId, deleting, scope);
            void refreshPins();
            await cache.cancelQueries({
              queryKey: chatKeys.history(identity, chatId),
            });
            cache.setQueryData<History>(
              chatKeys.history(identity, chatId),
              (old) => (old ? removeMessagesFromHistory(old, deleting) : old),
            );
            setSelected((current) =>
              current.filter((id) => !deleting.includes(id)),
            );
            if (reply && deleting.includes(reply.message.id)) setReply(undefined);
            if (editing && deleting.includes(editing.id)) cancelEdit();
            void cache.invalidateQueries({ queryKey: chatKeys.list(identity) });
            for (const key of ["shared-content", "message-search", "message-days"]) {
              void cache.invalidateQueries({ queryKey: [key, identity, chatId] });
            }
          }}
        />
      )}
      {forwarding && (
        <ForwardDialog
          open={true}
          count={forwarding.ids.length}
          onClose={() => setForwarding(undefined)}
          onForward={async (target) => {
            if (forwarding.photoId) {
              await forwardMessages(chatId, forwarding.ids, target, forwarding.photoId);
            } else {
              await forwardMessages(chatId, forwarding.ids, target);
              setSelected([]);
            }
            void cache.invalidateQueries({ queryKey: chatKeys.list(identity) });
            void cache.invalidateQueries({
              queryKey: chatKeys.history(identity, target),
            });
            const destination = cache
              .getQueryData<Chat[]>(chatKeys.list(identity))
              ?.find((chat) => chat.id === target);
            toast.success(
              destination?.savedOwnerId
                ? "Saved to Saved Messages"
                : "Messages forwarded",
            );
          }}
        />
      )}
      {pinsOpen && (
        <PinnedMessagesView
          messages={pins.data ?? []}
          busy={history.navigating}
          onJump={(id) => void jumpToPin(id)}
          onClose={() => {
            setPinsOpen(false);
            requestAnimationFrame(() =>
              (pinListTrigger.current ?? container.current)?.focus({
                preventScroll: true,
              }),
            );
          }}
        />
      )}
      {search.open && !pinsOpen && (
        <MessageSearchPanel
          chatId={chatId}
          currentUserId={user?.id}
          title={searchTitle}
          selectedId={focusedMessage?.id}
          onSelect={focusMessage}
        />
      )}
    </div>
  );
}
