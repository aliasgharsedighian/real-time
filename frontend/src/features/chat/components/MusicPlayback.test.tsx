import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { ConnectionMonitor } from "@/app/ConnectionMonitor";
import { ConnectionStatus } from "@/shared/components/ConnectionStatus";
import { useSocketUnavailable } from "@/shared/lib/socket-availability";
import { fetchFileBlob } from "@/features/uploads/Media";
import type { MediaFile } from "@/features/uploads/api";
import { getSharedContent } from "../api";
import { MusicMessage, MusicPlaybackBar } from "./MusicPlayback";
import { VoicePlaybackProvider } from "./VoicePlayback";

vi.mock("@/features/uploads/Media", () => ({ fetchFileBlob: vi.fn() }));
vi.mock("../api", () => ({ getSharedContent: vi.fn() }));

afterEach(() => {
  cleanup();
  useSocketUnavailable.setState(false);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const track = (id: string, title: string): MediaFile => ({
  id,
  title,
  artist: "Mina",
  kind: "MUSIC",
  mimeType: "audio/mp4",
  size: 100,
  duration: 30,
  width: 0,
  height: 0,
});

it("plays adjacent music from the source chat across pages and keeps playing when the sheet closes", async () => {
  const first = track("first", "First song");
  const second = track("second", "Second song");
  const third = track("third", "Third song");
  vi.mocked(getSharedContent).mockImplementation(
    async (_chat, _kind, before) => ({
      counts: { IMAGE: 0, VIDEO: 0, AUDIO: 0, MUSIC: 3, LINK: 0 },
      messages: (before ? [first] : [third, second]).map((file) => ({
        id: file === first ? 1 : file === second ? 2 : 3,
        chatId: 7,
        senderId: 2,
        content: "",
        createdAt: "",
        attachments: [file],
      })),
      nextCursor: before ? null : 2,
    }),
  );
  vi.mocked(fetchFileBlob).mockClear().mockResolvedValue(new Blob());
  let online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ status: "ok" })));
  const players: FakeAudio[] = [];
  class FakeAudio {
    paused = true;
    ended = false;
    currentTime = 0;
    duration = 30;
    onplay?: () => void;
    onpause?: () => void;
    onended?: () => void;
    constructor() {
      players.push(this);
    }
    async play() {
      this.paused = false;
      this.ended = false;
      this.onplay?.();
    }
    pause() {
      this.paused = true;
      this.onpause?.();
    }
    removeAttribute() {}
    load() {}
  }
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, {
      createObjectURL: () => "blob:music",
      revokeObjectURL: vi.fn(),
    }),
  );

  const client = new QueryClient();
  function dashboard(inChat: boolean) {
    return (
      <QueryClientProvider client={client}>
        <ConnectionMonitor>
          <VoicePlaybackProvider>
            <MusicPlaybackBar />
            {inChat && <MusicMessage chatId={7} file={second} />}
          </VoicePlaybackProvider>
          <ConnectionStatus />
        </ConnectionMonitor>
      </QueryClientProvider>
    );
  }
  const { rerender } = render(dashboard(true));
  fireEvent.click(screen.getByRole("button", { name: "Play Second song" }));
  await screen.findByRole("button", { name: "Pause music" });
  act(() => useSocketUnavailable.setState(true));
  expect(screen.getByText("Connecting…")).toBeTruthy();
  expect(players[0].paused).toBe(false);
  online = false;
  act(() => window.dispatchEvent(new Event("offline")));
  expect(screen.getByText("Waiting for internet…")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pause music" })).toBeTruthy();
  online = true;
  await act(async () => window.dispatchEvent(new Event("online")));
  act(() => useSocketUnavailable.setState(false));
  expect(players).toHaveLength(1);
  expect(players[0].paused).toBe(false);
  rerender(dashboard(false));
  expect(players[0].paused).toBe(false);
  function finishTrack(player: FakeAudio) {
    act(() => {
      player.ended = true;
      player.paused = true;
      player.onended?.();
    });
  }
  finishTrack(players[0]);
  await screen.findByText("Third song");
  await screen.findByRole("button", { name: "Pause music" });
  expect(screen.queryByRole("dialog")).toBeNull();
  finishTrack(players[1]);
  fireEvent.click(screen.getByRole("button", { name: "Open music playlist" }));
  const sheet = within(screen.getByRole("dialog", { name: "Music playlist" }));
  await sheet.findByRole("button", { name: "Play First song" });
  expect(getSharedContent).toHaveBeenCalledWith(
    7,
    "MUSIC",
    2,
    expect.any(AbortSignal),
  );
  expect(sheet.getByRole("button", { name: "Play Third song" }).getAttribute("aria-current")).toBe("true");
  expect((sheet.getByRole("button", { name: "Next track" }) as HTMLButtonElement).disabled).toBe(true);
  expect(players).toHaveLength(2);

  vi.stubGlobal(
    "PointerEvent",
    class extends MouseEvent {
      pointerId = 1;
    },
  );
  const seek = sheet.getByRole("slider", { name: "Seek in music" });
  vi.spyOn(seek, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 0, 300, 28));
  fireEvent.pointerDown(seek, { button: 0, clientX: 110 });
  fireEvent.pointerMove(seek, { clientX: 210 });
  expect(seek.getAttribute("aria-valuetext")).toBe("0:20");
  expect(players[1].currentTime).toBe(0);
  expect(players[1].paused).toBe(true);
  fireEvent.pointerCancel(seek);
  expect(seek.getAttribute("aria-valuetext")).toBe("0:00");

  fireEvent.click(sheet.getByRole("button", { name: "Play music" }));
  await sheet.findByRole("button", { name: "Pause music" });
  fireEvent.pointerDown(seek, { button: 0, clientX: 110 });
  fireEvent.pointerMove(seek, { clientX: 210 });
  expect(players[1].currentTime).toBe(0);
  expect(players[1].paused).toBe(false);
  fireEvent.pointerUp(seek, { clientX: 160 });
  expect(players[1].currentTime).toBe(15);
  expect(seek.getAttribute("aria-valuetext")).toBe("0:15");
  expect(players[1].paused).toBe(false);

  const previous = sheet.getByRole("button", { name: "Previous track" });
  fireEvent.click(previous);
  expect(players[1].currentTime).toBe(0);
  expect(players).toHaveLength(2);
  expect(sheet.getByRole("button", { name: "Pause Third song" })).toBeTruthy();

  online = false;
  act(() => window.dispatchEvent(new Event("offline")));
  fireEvent.change(seek, { target: { value: "5" } });
  expect(players[1].currentTime).toBe(5);
  fireEvent.click(previous);
  await sheet.findByRole("button", { name: "Pause Second song" });
  fireEvent.click(sheet.getByRole("button", { name: "Next track" }));
  await sheet.findByRole("button", { name: "Pause Third song" });
  expect(fetchFileBlob).toHaveBeenCalledTimes(2);
  online = true;
  await act(async () => window.dispatchEvent(new Event("online")));

  const repeatOff = sheet.getByRole("button", { name: "Repeat off" });
  expect(repeatOff.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(repeatOff);
  const repeatAll = sheet.getByRole("button", { name: "Repeat playlist" });
  expect(repeatAll.getAttribute("aria-pressed")).toBe("true");
  finishTrack(players[3]);
  await sheet.findByRole("button", { name: "Pause First song" });
  const playing = players[4];
  fireEvent.click(repeatAll);
  const repeatOne = sheet.getByRole("button", { name: "Repeat current track" });
  expect(repeatOne.getAttribute("aria-pressed")).toBe("true");
  expect(within(repeatOne).getByText("1")).toBeTruthy();
  playing.currentTime = playing.duration;
  finishTrack(playing);
  expect(playing.currentTime).toBe(0);
  expect(playing.paused).toBe(false);
  expect(players).toHaveLength(5);
  fireEvent.click(repeatOne);
  expect(sheet.getByRole("button", { name: "Repeat off" })).toBeTruthy();
  expect(previous).toHaveProperty("disabled", true);
  fireEvent.change(sheet.getByRole("slider"), { target: { value: "6" } });
  expect(previous).toHaveProperty("disabled", false);
  fireEvent.click(previous);
  expect(playing.currentTime).toBe(0);
  expect(players).toHaveLength(5);
  fireEvent.click(sheet.getByRole("button", { name: "Shuffle" }));
  expect(
    sheet.getByRole("button", { name: "Shuffle" }).getAttribute("aria-pressed"),
  ).toBe("true");

  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.getByRole("dialog")).toBeTruthy();
  const dialog = screen.getByRole("dialog");
  const handle = sheet.getByRole("button", { name: "Close music playlist" });
  fireEvent.pointerDown(handle, { button: 0, clientY: 100 });
  fireEvent.pointerMove(handle, { clientY: 175 });
  expect(dialog.style.translate).toBe("0 75px");
  fireEvent.pointerMove(handle, { clientY: 120 });
  expect(dialog.style.translate).toBe("0 20px");
  fireEvent.pointerUp(handle, { clientY: 120 });
  fireEvent.click(handle, { detail: 1 });
  expect(dialog.style.translate).toBe("0 0px");
  expect(screen.getByRole("dialog")).toBe(dialog);

  fireEvent.pointerDown(handle, { button: 0, clientY: 100 });
  fireEvent.pointerMove(handle, { clientY: 230 });
  fireEvent.pointerUp(handle, { clientY: 230 });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(playing.paused).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Open music playlist" }));
  expect(screen.getByRole("dialog").style.translate).toBe("0 0px");
  fireEvent.click(screen.getByRole("button", { name: "Close music playlist" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(playing.paused).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: "Open music playlist" }));
  const overlay = document.querySelector('[data-slot="dialog-overlay"]')!;
  // Radix attaches its outside-pointer listener after the opening event.
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  fireEvent.pointerDown(overlay, { button: 0 });
  fireEvent.click(overlay);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(playing.paused).toBe(false);

  fireEvent.click(
    screen.getByRole("button", { name: "Stop music and close player" }),
  );
  expect(playing.paused).toBe(true);
});

it("fetches music for in-site playback only after Play and shows progress on Play", async () => {
  const file = track("playback", "Evening");
  let report!: (loaded: number, total?: number) => void;
  vi.mocked(fetchFileBlob).mockClear();
  vi.mocked(fetchFileBlob).mockImplementationOnce((_id, _signal, onProgress) => {
    report = onProgress!;
    return new Promise(() => {});
  });
  render(
    <VoicePlaybackProvider>
      <MusicMessage file={file} chatId={7} />
    </VoicePlaybackProvider>,
  );
  const play = screen.getByRole("button", { name: "Play Evening" });
  expect(fetchFileBlob).not.toHaveBeenCalled();
  fireEvent.click(play);
  act(() => report(35, 100));
  expect(play.getAttribute("aria-busy")).toBe("true");
  expect(within(play).getByText("35%")).toBeTruthy();
  expect(fetchFileBlob).toHaveBeenCalledTimes(1);
});

it("reuses received audio when the browser requires a second Play tap", async () => {
  const file = track("gesture", "Evening");
  vi.mocked(fetchFileBlob).mockClear();
  vi.mocked(fetchFileBlob).mockResolvedValueOnce(new Blob());
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: () => "blob:music",
    revokeObjectURL: vi.fn(),
  }));
  vi.stubGlobal("Audio", class {
    paused = true;
    currentTime = 0;
    duration = 30;
    onplay?: () => void;
    async play() {
      if (this.onplay && playAttempts++ === 0)
        throw new DOMException("User gesture required", "NotAllowedError");
      this.paused = false;
      this.onplay?.();
    }
    pause() {}
    removeAttribute() {}
    load() {}
  });
  let playAttempts = 0;
  render(
    <VoicePlaybackProvider>
      <MusicMessage file={file} chatId={7} />
    </VoicePlaybackProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Play Evening" }));
  expect(await screen.findByText("Ready to play. Tap Play.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Play Evening" }));
  expect(await screen.findByRole("button", { name: "Pause Evening" })).toBeTruthy();
  expect(screen.queryByText("Ready to play. Tap Play.")).toBeNull();
  expect(fetchFileBlob).toHaveBeenCalledTimes(1);
});

it.each([2, 3])("recovers from a media error (%s) using the same downloaded file and position", async (code) => {
  const file = track("renderer-retry", "Evening");
  const blob = new Blob(["music"], { type: "audio/mp4" });
  vi.mocked(fetchFileBlob).mockClear();
  vi.mocked(fetchFileBlob).mockResolvedValueOnce(blob);
  const createObjectURL = vi.fn(() => "blob:music");
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL,
    revokeObjectURL: vi.fn(),
  }));
  vi.stubGlobal("MediaError", { MEDIA_ERR_NETWORK: 2, MEDIA_ERR_DECODE: 3 });
  const players: FakeAudio[] = [];
  class FakeAudio {
    paused = true;
    currentTime = 0;
    duration = 30;
    error = null as { code: number } | null;
    onerror?: () => void;
    constructor() {
      players.push(this);
    }
    async play() { this.paused = false; }
    pause() { this.paused = true; }
    removeAttribute() {}
    load() {}
  }
  vi.stubGlobal("Audio", FakeAudio);
  const showError = vi.spyOn(toast, "error");
  try {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <VoicePlaybackProvider>
          <MusicPlaybackBar realtime={false} />
          <MusicMessage file={file} chatId={7} />
        </VoicePlaybackProvider>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Play Evening" }));
    await screen.findByRole("button", { name: "Pause Evening" });

    const [original] = players;
    original.currentTime = 12;
    original.error = { code };
    act(() => original.onerror?.());
    expect(players).toHaveLength(2);
    expect(players[1].currentTime).toBe(12);
    expect(screen.getByRole("button", { name: "Pause Evening" })).toBeTruthy();
    expect(fetchFileBlob).toHaveBeenCalledTimes(1);
    expect(createObjectURL.mock.calls).toEqual([[blob], [blob]]);
    expect(showError).not.toHaveBeenCalled();

    players[1].error = { code };
    act(() => players[1].onerror?.());
    expect(players).toHaveLength(2);
    expect(screen.getByRole("region", { name: "Music player" })).toBeTruthy();
    expect(showError).toHaveBeenCalledWith("Unable to play music. Tap play to retry.");
    fireEvent.click(screen.getByRole("button", { name: "Play music" }));
    await screen.findByRole("button", { name: "Pause music" });
    expect(players[2].currentTime).toBe(12);
    expect(fetchFileBlob).toHaveBeenCalledTimes(1);
  } finally {
    showError.mockRestore();
  }
});

it("shows download progress and plays the saved track without another request", async () => {
  const file = track("download", "Evening");
  let finish!: (blob: Blob) => void;
  let report!: (loaded: number, total?: number) => void;
  vi.mocked(fetchFileBlob).mockClear().mockImplementationOnce(
    (_id, _signal, onProgress) => {
      report = onProgress!;
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  );
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, {
      createObjectURL: () => "blob:download",
      revokeObjectURL: vi.fn(),
    }),
  );
  vi.stubGlobal("Audio", class {
    paused = true;
    currentTime = 0;
    duration = 30;
    async play() { this.paused = false; }
    pause() {}
    removeAttribute() {}
    load() {}
  });
  const save = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  try {
    render(<VoicePlaybackProvider><MusicMessage file={file} chatId={7} /></VoicePlaybackProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Download Evening" }));
    act(() => report(35, 100));
    expect(
      screen.getByRole("button", { name: "Downloading 35%" }),
    ).toBeTruthy();
    await act(async () => finish(new Blob()));
    expect(save.mock.contexts[0]).toMatchObject({
      href: "blob:download",
      download: "Evening.m4a",
    });
    expect(
      screen.getByRole("button", { name: "Download Evening" }),
    ).toBeTruthy();
    vi.mocked(fetchFileBlob).mockRejectedValue(new Error("Offline"));
    fireEvent.click(screen.getByRole("button", { name: "Play Evening" }));
    await screen.findByRole("button", { name: "Pause Evening" });
    expect(fetchFileBlob).toHaveBeenCalledTimes(1);
  } finally {
    save.mockRestore();
  }
});
