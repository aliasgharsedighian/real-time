import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Pause, Play, X } from "lucide-react";
import { toast } from "sonner";
import { DeletedAttachment, isDeletedAttachment } from "@/features/uploads/DeletedAttachment";
import { fetchFileBlob, useFileUrl } from "@/features/uploads/Media";
import type { MediaFile } from "@/features/uploads/api";
import { Button } from "@/shared/ui/button";

const speeds = [1, 1.5, 2] as const;
const musicCacheLimit = 64 * 1024 * 1024;
const musicCacheTracks = 16;

interface VoiceTrack {
  key: string;
  sender: string;
  duration: number;
  music?: { chatId: number; file: MediaFile };
}

interface Playback {
  track: VoiceTrack;
  playing: boolean;
  elapsed: number;
  loading?: boolean;
  transferPercent?: number;
  needsPlayGesture?: boolean;
  ended?: boolean;
  duration: number;
}

const VoiceContext = createContext<{
  current: Playback | null;
  speed: number;
  start: (track: VoiceTrack, blob: Blob) => void;
  startMusic: (chatId: number, file: MediaFile) => void;
  loadMusic: typeof fetchFileBlob;
  seek: (seconds: number) => void;
  restartMusic: (minimumElapsed?: number) => boolean;
  acknowledgeEnd: () => void;
  toggle: () => void;
  changeSpeed: () => void;
  stop: () => void;
} | null>(null);

export const usePlayback = () => useContext(VoiceContext);

export function VoicePlaybackProvider({ children }: { children: ReactNode }) {
  const request = useRef<AbortController>(null);
  const player = useRef<{
    audio: HTMLAudioElement;
    url: string;
    restart?: () => void;
    failed?: boolean;
  }>(null);
  const musicCache = useRef(new Map<string, Blob>());
  const [current, setCurrent] = useState<Playback | null>(null);
  const [speedIndex, setSpeedIndex] = useState(0);
  const speed = speeds[speedIndex];

  const loadMusic = useCallback<typeof fetchFileBlob>(async (id, signal, onProgress) => {
    signal.throwIfAborted();
    const files = musicCache.current;
    const cached = files.get(id);
    if (cached) {
      files.delete(id);
      files.set(id, cached);
      return cached;
    }

    const blob = await fetchFileBlob(id, signal, onProgress);
    signal.throwIfAborted();
    if (blob.size > musicCacheLimit) return blob;

    files.delete(id);
    files.set(id, blob);
    let bytes = 0;
    for (const file of files.values()) bytes += file.size;
    for (const [fileId, file] of files) {
      if (bytes <= musicCacheLimit && files.size <= musicCacheTracks) break;
      files.delete(fileId);
      bytes -= file.size;
    }
    return blob;
  }, []);

  const release = useCallback(() => {
    request.current?.abort();
    request.current = null;
    const active = player.current;
    if (!active) return;
    player.current = null;
    active.audio.pause();
    active.audio.removeAttribute("src");
    active.audio.load();
    URL.revokeObjectURL(active.url);
  }, []);

  useEffect(() => release, [release]);

  const stop = useCallback(() => {
    release();
    setCurrent(null);
  }, [release]);

  const fail = useCallback(
    (audio: HTMLAudioElement, track: VoiceTrack) => {
      const active = player.current;
      if (active?.audio !== audio || active.failed) return;
      if (active.restart) {
        active.failed = true;
        audio.pause();
        setCurrent((value) => value?.track === track
          ? { ...value, playing: false, elapsed: audio.currentTime, ended: false }
          : value);
        toast.error("Unable to play music. Tap play to retry.");
      } else {
        stop();
        toast.error("Unable to play voice message.");
      }
    },
    [stop],
  );

  const play = useCallback(
    (audio: HTMLAudioElement, track: VoiceTrack) => {
      void audio.play().catch((error: unknown) => {
        if (error instanceof DOMException) {
          if (error.name === "AbortError") return;
          if (error.name === "NotAllowedError" && track.music) {
            // A browser can require a second tap after the authenticated download.
            if (player.current?.audio === audio)
              setCurrent((value) =>
                value?.track === track
                  ? { ...value, playing: false, needsPlayGesture: true }
                  : value,
              );
            return;
          }
        }
        fail(audio, track);
      });
    },
    [fail],
  );

  const start = useCallback(
    (track: VoiceTrack, blob: Blob) => {
      function createPlayer(position: number, canRetry: boolean) {
        release();
        // The dashboard owns this URL even after the message bubble unmounts.
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        player.current = {
          audio,
          url,
          restart: track.music ? () => createPlayer(audio.currentTime, true) : undefined,
        };
        audio.playbackRate = track.music ? 1 : speed;
        if (position > 0) audio.currentTime = position;

        function sync() {
          if (player.current?.audio !== audio) return;
          setCurrent((previous) => ({
            track,
            playing: !audio.paused,
            elapsed: audio.currentTime,
            duration: Number.isFinite(audio.duration)
              ? audio.duration
              : track.duration,
            ended: previous?.track === track && previous.ended && audio.ended,
            needsPlayGesture:
              audio.paused && previous?.track === track && previous.needsPlayGesture,
          }));
        }

        audio.onplay = sync;
        audio.onpause = sync;
        audio.ontimeupdate = sync;
        audio.ondurationchange = sync;
        audio.onseeked = sync;
        audio.onended = () => {
          if (player.current?.audio !== audio) return;
          if (track.music)
            setCurrent(
              (value) => value && { ...value, playing: false, ended: true },
            );
          else stop();
        };
        audio.onerror = () => {
          if (player.current?.audio !== audio) return;
          const code = audio.error?.code;
          if (track.music && canRetry &&
            (code === MediaError.MEDIA_ERR_NETWORK || code === MediaError.MEDIA_ERR_DECODE)) {
            // Restart from the same downloaded Blob after a transient media error.
            createPlayer(audio.currentTime, false);
          } else {
            fail(audio, track);
          }
        };
        play(audio, track);
        sync();
      }
      createPlayer(0, true);
    },
    [fail, play, release, speed, stop],
  );

  const startMusic = useCallback(
    (chatId: number, file: MediaFile) => {
      release();
      const track = {
        key: file.id,
        sender: "",
        duration: file.duration ?? 0,
        music: { chatId, file },
      };
      const controller = new AbortController();
      request.current = controller;
      const pending = {
        track,
        playing: false,
        elapsed: 0,
        duration: track.duration,
      };
      setCurrent({ ...pending, loading: true });
      void loadMusic(file.id, controller.signal, (loaded, total) => {
        if (request.current !== controller) return;
        const transferPercent = Math.min(99, Math.floor(100 * loaded / (total || file.size || 1)));
        setCurrent((value) =>
          value?.track === track && value.loading ? { ...value, transferPercent } : value,
        );
      })
        .then((blob) => {
          if (request.current === controller) start(track, blob);
        })
        .catch((error: unknown) => {
          if (request.current !== controller) return;
          request.current = null;
          setCurrent(pending);
          toast.error(isDeletedAttachment(error) ? "This file was deleted." : "Unable to load music. Tap play to retry.");
        });
    },
    [loadMusic, release, start],
  );

  const seek = useCallback((seconds: number) => {
    const audio = player.current?.audio;
    if (!audio || !Number.isFinite(seconds)) return;
    audio.currentTime = seconds;
    setCurrent(
      (value) => value && { ...value, elapsed: seconds, ended: false },
    );
  }, []);

  const acknowledgeEnd = useCallback(() => {
    setCurrent((value) => value && { ...value, ended: false });
  }, []);

  const restartMusic = useCallback((minimumElapsed?: number) => {
    const active = player.current;
    if (!active?.restart || !current?.track.music) return false;
    if (minimumElapsed !== undefined && active.audio.currentTime <= minimumElapsed)
      return false;

    seek(0);
    if (active.failed) active.restart();
    else if (active.audio.paused) play(active.audio, current.track);
    return true;
  }, [current?.track, play, seek]);

  const toggle = useCallback(() => {
    if (!current || current.loading) return;
    const active = player.current;
    if (!active) {
      const music = current.track.music;
      if (music) startMusic(music.chatId, music.file);
    } else if (active.failed) {
      active.restart?.();
    } else if (active.audio.paused) {
      play(active.audio, current.track);
    } else {
      active.audio.pause();
    }
  }, [current, play, startMusic]);

  function changeSpeed() {
    const next = (speedIndex + 1) % speeds.length;
    if (player.current) player.current.audio.playbackRate = speeds[next];
    setSpeedIndex(next);
  }

  return (
    <VoiceContext.Provider
      value={{
        current,
        speed,
        start,
        startMusic,
        loadMusic,
        seek,
        restartMusic,
        acknowledgeEnd,
        toggle,
        changeSpeed,
        stop,
      }}
    >
      {children}
    </VoiceContext.Provider>
  );
}

export function playbackProgress(current: Playback | null) {
  return current?.duration
    ? Math.min(1, current.elapsed / current.duration)
    : 0;
}

export function formatPlaybackTime(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export function VoicePlaybackBar() {
  const voice = useContext(VoiceContext);
  if (!voice?.current || voice.current.track.music) return null;
  const { current, speed, toggle, changeSpeed, stop } = voice;
  const Icon = current.playing ? Pause : Play;

  return (
    <section
      aria-label="Voice message player"
      className="relative mx-3 my-2 grid shrink-0 grid-cols-[2.75rem_minmax(0,1fr)_auto_2.75rem] items-center overflow-hidden rounded-full border border-border bg-card/90 shadow-sm sm:mx-5"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 rounded-full"
        aria-label={
          current.playing ? "Pause voice message" : "Play voice message"
        }
        onClick={toggle}
      >
        <Icon className="fill-current" />
      </Button>
      <div className="min-w-0 text-center leading-tight">
        <p className="truncate text-sm font-medium" dir="auto">
          {current.track.sender}
        </p>
        <p className="text-xs text-muted-foreground">Voice Message</p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-11 rounded-full px-2 tabular-nums"
        aria-label={`Playback speed x${speed}. Change speed`}
        onClick={changeSpeed}
      >
        x{speed}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 rounded-full"
        aria-label="Close voice player"
        onClick={stop}
      >
        <X />
      </Button>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left bg-brand motion-safe:transition-transform motion-safe:duration-250 motion-safe:ease-linear"
        style={{ transform: `scaleX(${playbackProgress(current)})` }}
      />
    </section>
  );
}

const waveHeights = Array.from(
  { length: 44 },
  (_, index) => 4 + ((index * index * 13 + index * 7) % 23),
);

function VoiceWave({
  className,
  clipPath,
}: {
  className: string;
  clipPath?: string;
}) {
  return (
    <div
      className={`absolute inset-0 flex items-end justify-between gap-px ${className}`}
      style={{ clipPath }}
    >
      {waveHeights.map((height, index) => (
        <span
          key={index}
          className="max-w-[3px] flex-1 rounded-full bg-current"
          style={{ height }}
        />
      ))}
    </div>
  );
}

export function VoiceMessage({
  file,
  messageId,
  sender,
}: {
  file: MediaFile;
  messageId: number;
  sender: string;
}) {
  const voice = useContext(VoiceContext);
  const media = useFileUrl(file.expiredAt ? undefined : file.id);
  if (file.expiredAt || isDeletedAttachment(media.error)) return <DeletedAttachment file={file} />;
  const key = `${messageId}:${file.id}`;
  const current = voice?.current?.track.key === key ? voice.current : null;
  const Icon = current?.playing ? Pause : Play;
  const duration = file.duration ?? 0;
  const shownTime = current ? current.elapsed : duration;

  return (
    <div className="w-[min(17rem,58vw)] max-w-full">
      <div className="flex items-center gap-3">
        <Button
          type="button"
          size="icon"
          className="size-11 shrink-0 rounded-full ring-4 ring-primary/20"
          aria-label={
            current?.playing ? "Pause voice message" : "Play voice message"
          }
          disabled={!current && (!voice || !media.data)}
          onClick={() => {
            if (current) voice?.toggle();
            else if (media.data)
              voice?.start({ key, sender, duration }, media.data);
          }}
        >
          <Icon className="fill-current" />
        </Button>
        <div className="min-w-0 flex-1">
          <div aria-hidden="true" className="relative h-7">
            <VoiceWave className="opacity-25" />
            <VoiceWave
              className="text-brand motion-safe:transition-[clip-path] motion-safe:duration-250 motion-safe:ease-linear"
              clipPath={`inset(0 ${100 - 100 * playbackProgress(current)}% 0 0)`}
            />
          </div>
          {media.isError ? (
            <button
              type="button"
              className="text-xs underline"
              onClick={() => void media.refetch()}
            >
              Retry voice download
            </button>
          ) : (
            <span className="block text-xs tabular-nums text-muted-foreground">
              {media.isPending
                ? "Loading voice…"
                : formatPlaybackTime(shownTime)}
            </span>
          )}
        </div>
      </div>
      {media.url && (
        <a
          href={media.url}
          download={`batgram-${file.id}.m4a`}
          className="ml-14 text-xs underline"
        >
          Download · {(file.size / 1024 / 1024).toFixed(2)} MB
        </a>
      )}
    </div>
  );
}
