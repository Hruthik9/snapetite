"use client";
import { useRef } from "react";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import { Copy, Trash2 } from "lucide-react";

const THRESHOLD = 88;

/**
 * Swipe a card left to delete, right to log again. Buttons remain the accessible path
 * (EntrySheet has both actions), so swiping is a shortcut, never the only way.
 */
export function SwipeRow({ children, onDelete, onAgain, disabled }: { children: React.ReactNode; onDelete: () => void; onAgain?: () => void; disabled?: boolean }) {
  const x = useMotionValue(0);
  const delOpacity = useTransform(x, [-THRESHOLD, -24, 0], [1, 0.4, 0]);
  const againOpacity = useTransform(x, [0, 24, THRESHOLD], [0, 0.4, 1]);
  const fired = useRef(false);
  const dragged = useRef(false);
  if (disabled) return <>{children}</>;

  const buzz = () => {
    try {
      navigator.vibrate?.(10);
    } catch {
      /* not supported (iOS) */
    }
  };

  return (
    <div className="relative overflow-hidden rounded-[22px]">
      <motion.div style={{ opacity: againOpacity }} className="absolute inset-0 flex items-center bg-success pl-6 text-white" aria-hidden>
        <Copy className="h-5 w-5" /><span className="ml-2 text-sm font-semibold">Log again</span>
      </motion.div>
      <motion.div style={{ opacity: delOpacity }} className="absolute inset-0 flex items-center justify-end bg-danger pr-6 text-white" aria-hidden>
        <span className="mr-2 text-sm font-semibold">Delete</span><Trash2 className="h-5 w-5" />
      </motion.div>
      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0.6, right: onAgain ? 0.6 : 0 }}
        style={{ x, touchAction: "pan-y" }}
        onDragStart={() => {
          fired.current = false;
          dragged.current = true;
        }}
        onClickCapture={(e) => {
          // a drag that ends over the card must not also "tap" it
          if (dragged.current) {
            e.preventDefault();
            e.stopPropagation();
            dragged.current = false;
          }
        }}
        onPointerDown={() => (dragged.current = false)}
        onDrag={(_, info) => {
          if (!fired.current && Math.abs(info.offset.x) > THRESHOLD) {
            fired.current = true;
            buzz();
          }
        }}
        onDragEnd={(_, info) => {
          if (info.offset.x < -THRESHOLD) {
            animate(x, -600, { duration: 0.2 }).then(onDelete);
          } else {
            if (info.offset.x > THRESHOLD && onAgain) onAgain();
            animate(x, 0, { type: "spring", stiffness: 500, damping: 40 });
          }
        }}
        className="relative"
      >
        {children}
      </motion.div>
    </div>
  );
}
