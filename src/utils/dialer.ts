import type { SyntheticEvent } from "react";

export const getSafeRecordingUrl = (url?: string): string => {
  if (!url) return "";

  // Legacy Stringee recordings are retained in call history, but their retired proxy is not called.
  if (url.includes("stringee.com")) return "";

  return url;
};

// Only one recording plays at a time: pause every other <audio> on the page
export const pauseOtherAudio = (e: SyntheticEvent<HTMLAudioElement>) => {
  document.querySelectorAll("audio").forEach((audio) => {
    if (audio !== e.currentTarget && !audio.paused) audio.pause();
  });
};
