import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

const SESSION_KEY = "samadhan_setu_preloader_seen";

interface PreloaderProps {
  onComplete?: () => void;
}

export function Preloader({ onComplete }: PreloaderProps) {
  const [visible, setVisible] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(SESSION_KEY) !== "1";
    } catch {
      return true;
    }
  });
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const finishedRef = useRef(false);

  const finishPreloader = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // Ignore storage failures in restricted contexts
    }
    setVisible(false);
    onComplete?.();
  };

  useEffect(() => {
    if (!visible) return;
    const fallbackTimer = window.setTimeout(() => {
      finishPreloader();
    }, 4500);

    if (videoRef.current) {
      videoRef.current.play().catch(() => {
        // Fallback timer handles transition if autoplay is blocked
      });
    }

    return () => window.clearTimeout(fallbackTimer);
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="samadhan-preloader"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.55, ease: "easeOut" }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-white px-6"
          aria-label="Samadhan Setu loading screen"
        >
          <div className="relative flex w-full max-w-md flex-col items-center">
            <video
              ref={videoRef}
              src="/Samadhan_Setu_preloader.mp4"
              autoPlay
              muted
              playsInline
              onEnded={finishPreloader}
              onError={finishPreloader}
              className="h-auto w-full max-w-[360px] rounded-2xl object-contain"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
