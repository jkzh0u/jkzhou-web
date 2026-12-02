"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Box, Play } from "lucide-react";

// The Super62 page's demo video. A button in the page header swaps the 3D model for the video:
// the model fades out and the video fades in, and a moment before the video ends it fades out
// again and the model comes back.

const VIDEO_URL = "https://assets.jkzhou.ca/projects/super62_demo.mp4";
const FADE_MS = 700;
// the video starts fading out this many seconds before it ends
const FADE_OUT_BEFORE_END = 1.2;

type Demo = {
  showing: boolean;
  toggle: () => void;
  setShowing: (showing: boolean) => void;
  stageRef: React.RefObject<HTMLDivElement | null>;
};

const DemoContext = createContext<Demo | null>(null);

function useDemo() {
  const demo = useContext(DemoContext);
  if (!demo) throw new Error("C62 demo components need a C62DemoProvider");
  return demo;
}

export function C62DemoProvider({ children }: { children: ReactNode }) {
  const [showing, setShowing] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const toggle = useCallback(() => {
    setShowing((current) => {
      const next = !current;
      // stacked on a phone the button is above the model, so bring the model into view
      if (next && stageRef.current && !window.matchMedia("(min-width: 1024px)").matches) {
        const top = stageRef.current.getBoundingClientRect().top + window.scrollY - 80;
        window.scrollTo({ top, behavior: "smooth" });
      }
      return next;
    });
  }, []);

  return <DemoContext.Provider value={{ showing, toggle, setShowing, stageRef }}>{children}</DemoContext.Provider>;
}

/** The header button that switches between the 3D model and the video */
export function C62DemoButton({ className = "" }: { className?: string }) {
  const { showing, toggle } = useDemo();
  const Icon = showing ? Box : Play;
  return (
    <button
      type="button"
      onClick={toggle}
      className={`group flex items-center justify-center gap-2 border border-neutral-300 px-3.5 text-neutral-800 transition-colors hover:border-neutral-900 hover:text-neutral-950 ${className}`}
    >
      <Icon className="size-4 shrink-0 text-neutral-500 transition-colors group-hover:text-neutral-900" aria-hidden="true" />
      {showing ? "show 3D model" : "watch demo"}
    </button>
  );
}

/** Holds the 3D model, and the video that fades in over it */
export function C62Stage({ children }: { children: ReactNode }) {
  const { showing, setShowing, stageRef } = useDemo();
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (showing) {
      video.currentTime = 0;
      video.muted = false;
      // sound is fine after the click, but if the browser refuses it, play without
      video.play().catch(() => {
        video.muted = true;
        video.play().catch(() => setShowing(false));
      });
      return;
    }

    // stop it once it has faded out
    const timer = setTimeout(() => video.pause(), FADE_MS);
    return () => clearTimeout(timer);
  }, [showing, setShowing]);

  return (
    <div ref={stageRef} className="relative lg:h-full">
      <div
        className={`transition-opacity ease-in-out lg:h-full ${showing ? "pointer-events-none opacity-0" : "opacity-100"}`}
        style={{ transitionDuration: `${FADE_MS}ms` }}
        aria-hidden={showing}
      >
        {children}
      </div>

      {/* sits where the model's stage is pinned, so the video stays in view as the page scrolls */}
      <div
        className={`absolute inset-0 transition-opacity ease-in-out ${showing ? "opacity-100" : "pointer-events-none opacity-0"}`}
        style={{ transitionDuration: `${FADE_MS}ms` }}
        aria-hidden={!showing}
      >
        <div className="sticky top-20 flex h-[74svh] items-center justify-center lg:top-24 lg:h-[calc(100svh-10rem)] lg:min-h-[480px]">
          {/* the same player as the videos page: the browser's own controls, to seek, pause and set the volume */}
          <video
            ref={videoRef}
            src={VIDEO_URL}
            aria-label="Super62 demo"
            controls
            playsInline
            preload="metadata"
            onTimeUpdate={(event) => {
              const video = event.currentTarget;
              // fade out as it plays to the end, not when someone has scrubbed to the end and paused
              if (
                showing &&
                !video.paused &&
                !video.seeking &&
                video.duration &&
                video.duration - video.currentTime <= FADE_OUT_BEFORE_END
              ) {
                setShowing(false);
              }
            }}
            onEnded={() => setShowing(false)}
            className="aspect-[9/16] h-full max-h-full max-w-full bg-black object-contain"
          />
        </div>
      </div>
    </div>
  );
}
