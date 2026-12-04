"use client";

import { useEffect, useRef, useState } from "react";

function pingNewOrder() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(740, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {}
}

export default function QueueWatcher({ pendingIds }: { pendingIds: number[] }) {
  const [sound, setSound] = useState(false);
  const [newNotice, setNewNotice] = useState(false);
  const prevRef = useRef<Set<number>>(new Set(pendingIds));

  useEffect(() => {
    const hasNew = pendingIds.some((id) => !prevRef.current.has(id));
    prevRef.current = new Set(pendingIds);
    if (hasNew) {
      setNewNotice(true);
      if (sound) pingNewOrder();
      const t = setTimeout(() => setNewNotice(false), 4500);
      return () => clearTimeout(t);
    }
  }, [pendingIds, sound]);

  return (
    <div className="flex items-center gap-2">
      {newNotice && (
        <span className="pill animate-pulse bg-brand text-white">New order arrived</span>
      )}
      <button
        type="button"
        onClick={() => setSound((s) => !s)}
        className={`rounded-[10px] border px-3 py-1.5 text-[12px] font-semibold ${
          sound ? "border-ok bg-ok-soft text-ok" : "border-line bg-white text-muted"
        }`}
      >
        {sound ? "Bell On" : "Bell Off"}
      </button>
    </div>
  );
}
