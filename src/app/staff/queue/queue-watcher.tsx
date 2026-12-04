"use client";

import { useEffect, useRef, useState } from "react";

function makeBellLoop(context: AudioContext) {
  // Two short tones followed by silence. The audio engine repeats the buffer
  // even when the browser throttles timers in a background tab.
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, rate, rate);
  const samples = buffer.getChannelData(0);
  for (const [offset, pitch] of [[0, 880], [0.27, 1046.5]]) {
    const start = Math.round(offset * rate);
    const length = Math.round(0.22 * rate);
    for (let i = 0; i < length; i++) {
      const time = i / rate;
      const envelope = Math.min(1, time / 0.008, (length - i) / (rate * 0.035));
      samples[start + i] = 0.38 * envelope * Math.sin(2 * Math.PI * pitch * time);
    }
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.connect(context.destination);
  return source;
}

export default function QueueWatcher({ recentOrderIds, userId }: { recentOrderIds: number[]; userId: number }) {
  const [sound, setSound] = useState(true);
  const [audioReady, setAudioReady] = useState(false);
  const [newNotice, setNewNotice] = useState(false);
  const [ringRequest, setRingRequest] = useState(0);
  const previous = useRef(recentOrderIds);
  const audio = useRef<AudioContext | null>(null);
  const preferenceKey = `canteen:queue:bell:${userId}`;
  const alertKey = `canteen:queue:alert:${userId}`;

  useEffect(() => {
    try {
      setSound(localStorage.getItem(preferenceKey) !== "off");
      setNewNotice(sessionStorage.getItem(alertKey) === "1");
    } catch { /* Storage is optional in private browsing. */ }

    const Audio = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return;
    const context = new Audio();
    audio.current = context;
    const update = () => setAudioReady(context.state === "running");
    update();
    context.addEventListener("statechange", update);
    return () => {
      context.removeEventListener("statechange", update);
      audio.current = null;
      void context.close().catch(() => {});
    };
  }, [preferenceKey, alertKey]);

  function unlockAudio() {
    const context = audio.current;
    if (context && context.state !== "running") void context.resume().catch(() => {});
  }

  useEffect(() => {
    if (!sound || audioReady) return;
    window.addEventListener("click", unlockAudio);
    window.addEventListener("keydown", unlockAudio);
    return () => {
      window.removeEventListener("click", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };
  }, [sound, audioReady]);

  useEffect(() => {
    const prior = previous.current;
    previous.current = recentOrderIds;
    // Removing a row can bring an older order into the end of this window.
    const oldest = prior[prior.length - 1] ?? 0;
    if (recentOrderIds.some((id) => id > oldest && !prior.includes(id))) {
      setNewNotice(true);
      setRingRequest((request) => request + 1);
      try { sessionStorage.setItem(alertKey, "1"); } catch {}
    }
  }, [recentOrderIds, alertKey]);

  useEffect(() => {
    if (!ringRequest || !sound || !audioReady || !audio.current) return;
    const context = audio.current;
    const source = makeBellLoop(context);
    source.onended = () => setRingRequest(0);
    source.start();
    source.stop(context.currentTime + 3);
    return () => {
      source.onended = null;
      source.stop();
      source.disconnect();
    };
  }, [sound, audioReady, ringRequest]);

  function dismiss() {
    setRingRequest(0);
    setNewNotice(false);
    try { sessionStorage.removeItem(alertKey); } catch {}
  }

  function toggleBell() {
    if (sound && !audioReady) {
      unlockAudio();
      return;
    }
    if (!sound) unlockAudio();
    else setRingRequest(0);
    setSound(!sound);
    try { localStorage.setItem(preferenceKey, sound ? "off" : "on"); } catch {}
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {newNotice && (
        <>
          <span role="status" className="pill bg-brand text-white">New order arrived</span>
          <button type="button" onClick={dismiss} className="btn btn-ghost btn-sm">Dismiss alert</button>
        </>
      )}
      <button
        type="button"
        onClick={toggleBell}
        aria-pressed={sound && audioReady}
        className={`rounded-[10px] border px-3 py-1.5 text-[12px] font-semibold ${
          sound && audioReady ? "border-ok bg-ok-soft text-ok" : "border-line bg-white text-muted"
        }`}
      >
        {sound && !audioReady ? "Enable bell sound" : sound ? "Bell On" : "Bell Off"}
      </button>
    </div>
  );
}
