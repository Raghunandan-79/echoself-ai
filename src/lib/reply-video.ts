type ReplyPlayback = {
  audio: HTMLAudioElement;
  audioUrl: string;
  video: { element: HTMLVideoElement; url: string } | null;
  onAudioFallback: () => void;
  onPlaying: (video: boolean) => void;
  onEnded: () => void;
  onError: () => void;
  onBlocked: () => void;
};

export function startReplyPlayback({
  audio, audioUrl, video, onAudioFallback, onPlaying, onEnded, onError, onBlocked,
}: ReplyPlayback, videoWaitMs = 1400) {
  const clip = video?.element;
  let active: HTMLMediaElement | null = clip ?? audio;
  let played = false;
  let blocked = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function reset(media: HTMLMediaElement) {
    media.pause();
    media.removeAttribute("src");
    media.load();
  }

  function finish(callback: () => void) {
    clearTimeout(timer);
    active = null;
    callback();
  }

  function fail(media: HTMLMediaElement) {
    if (media !== active) return;
    if (media === clip) useAudio();
    else finish(onError);
  }

  function play() {
    const media = active;
    if (!media) return;
    void media.play().catch(error => {
      if (media !== active) return;
      if (error?.name === "NotAllowedError") {
        blocked = true;
        onBlocked();
      } else {
        fail(media);
      }
    });
  }

  function useAudio() {
    clearTimeout(timer);
    const resumeAt = active === clip && played ? clip?.currentTime ?? 0 : 0;
    active = audio;
    played = false;
    blocked = false;
    if (clip) reset(clip);
    onAudioFallback();
    audio.src = audioUrl;
    if (resumeAt > 0) audio.currentTime = resumeAt;
    play();
  }

  function playing(event: Event) {
    if (event.currentTarget !== active || !active) return;
    clearTimeout(timer);
    blocked = false;
    played = true;
    onPlaying(active === clip);
  }

  function ended(event: Event) {
    if (event.currentTarget === active) finish(onEnded);
  }

  function error(event: Event) {
    fail(event.currentTarget as HTMLMediaElement);
  }

  const media = clip ? [audio, clip] : [audio];
  for (const item of media) {
    item.addEventListener("playing", playing);
    item.addEventListener("ended", ended);
    item.addEventListener("error", error);
  }
  if (video) {
    timer = setTimeout(() => {
      if (active === video.element && !played && !(blocked && video.element.readyState >= 2)) useAudio();
    }, videoWaitMs);
    video.element.src = video.url;
    play();
  } else {
    useAudio();
  }

  return {
    play,
    stop() {
      clearTimeout(timer);
      active = null;
      for (const item of media) {
        item.removeEventListener("playing", playing);
        item.removeEventListener("ended", ended);
        item.removeEventListener("error", error);
        if (item.hasAttribute("src")) reset(item);
      }
    },
  };
}
