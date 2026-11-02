"use client";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Camera, Flashlight, FlashlightOff, RefreshCw, SwitchCamera, ImageUp, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type CameraError = "denied" | "unavailable" | "in_use" | "insecure" | "interrupted" | "unknown";

const ERROR_TEXT: Record<CameraError, { title: string; body: string }> = {
  denied: {
    title: "Camera access is off",
    body: "Allow camera access for this site. On iPhone: Settings → Safari → Camera → Allow (or tap “aA” → Website Settings). You can also upload a photo instead.",
  },
  unavailable: { title: "No camera found", body: "Upload a photo from your library instead." },
  in_use: { title: "Camera is busy", body: "Another app is using the camera. Close it and tap Retry." },
  insecure: { title: "Camera needs HTTPS", body: "Open the app over https:// to use the camera." },
  interrupted: { title: "Camera paused", body: "The camera stream was interrupted. Tap Retry to resume." },
  unknown: { title: "Camera couldn't start", body: "Tap Retry, or upload a photo instead." },
};

export interface CameraHandle {
  video: HTMLVideoElement | null;
  capture: () => Promise<Blob | null>;
}

interface TorchCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
}

/**
 * Live camera with torch + camera switching. Requests permission only when mounted (i.e. when
 * the user opens the scanner), stops the stream when hidden (iOS kills it anyway) and restarts on return.
 */
export const CameraView = forwardRef<CameraHandle, {
  active: boolean;
  onUpload: (file: File) => void;
  overlay?: React.ReactNode;
  className?: string;
  onReady?: () => void;
}>(function CameraView({ active, onUpload, overlay, className, onReady }, ref) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<CameraError | null>(null);
  const [starting, setStarting] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceIdx, setDeviceIdx] = useState<number | null>(null);

  /** Releases the camera hardware (external system) — no React state here. */
  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const start = useCallback(async () => {
    if (!window.isSecureContext) return setError("insecure");
    if (!navigator.mediaDevices?.getUserMedia) return setError("unavailable");
    setStarting(true);
    setError(null);
    setTorchOn(false);
    stop();
    try {
      const deviceId = deviceIdx !== null ? devices[deviceIdx]?.deviceId : undefined;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
          : { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      track.addEventListener("ended", () => setError("interrupted"));
      const caps = (track.getCapabilities?.() ?? {}) as TorchCapabilities;
      setTorchSupported(Boolean(caps.torch));
      // continuous focus helps barcode reads on supporting devices
      track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        v.setAttribute("playsinline", "true");
        await v.play().catch(() => {});
      }
      if (!devices.length) {
        const all = await navigator.mediaDevices.enumerateDevices();
        setDevices(all.filter((d) => d.kind === "videoinput"));
      }
      onReady?.();
    } catch (e) {
      const name = (e as DOMException)?.name;
      setError(
        name === "NotAllowedError" || name === "SecurityError"
          ? "denied"
          : name === "NotFoundError" || name === "OverconstrainedError"
            ? "unavailable"
            : name === "NotReadableError" || name === "AbortError"
              ? "in_use"
              : "unknown",
      );
    } finally {
      setStarting(false);
    }
  }, [deviceIdx, devices, stop, onReady]);

  useEffect(() => {
    if (!active) {
      stop();
      return;
    }
    // Subscribing to an external system (the camera); state updates happen as part of that handshake.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    start();
    const onVis = () => {
      if (document.visibilityState === "hidden") stop();
      else start();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, deviceIdx]);

  useImperativeHandle(ref, () => ({
    get video() {
      return videoRef.current;
    },
    capture: async () => {
      const v = videoRef.current;
      if (!v || !v.videoWidth) return null;
      const c = document.createElement("canvas");
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext("2d")!.drawImage(v, 0, 0);
      return new Promise((res) => c.toBlob((b) => res(b), "image/jpeg", 0.92));
    },
  }));

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as MediaTrackConstraintSet] });
      setTorchOn(!torchOn);
    } catch {
      setTorchSupported(false);
    }
  }

  return (
    <div className={cn("relative overflow-hidden bg-black", className)}>
      <video ref={videoRef} className="h-full w-full object-cover" playsInline muted autoPlay aria-label="Camera preview" />
      {overlay}
      {(error || starting) && (
        <div className="absolute inset-0 grid place-items-center bg-black/80 p-6 text-center text-white">
          {starting && !error ? (
            <div className="flex flex-col items-center gap-3 text-sm text-white/70">
              <Camera className="h-8 w-8 animate-pulse" /> Starting camera…
            </div>
          ) : error ? (
            <div className="flex max-w-xs flex-col items-center gap-3">
              <AlertTriangle className="h-8 w-8 text-carbs" />
              <p className="text-lg font-semibold">{ERROR_TEXT[error].title}</p>
              <p className="text-sm text-white/70">{ERROR_TEXT[error].body}</p>
              <div className="mt-2 flex gap-2">
                {error !== "unavailable" && error !== "insecure" && (
                  <Button variant="secondary" onClick={start}><RefreshCw className="h-4 w-4" /> Retry</Button>
                )}
                <Button onClick={() => fileRef.current?.click()}><ImageUp className="h-4 w-4" /> Upload photo</Button>
              </div>
            </div>
          ) : null}
        </div>
      )}
      <div className="absolute right-3 top-3 flex flex-col gap-2">
        {torchSupported && (
          <button onClick={toggleTorch} aria-label={torchOn ? "Turn flashlight off" : "Turn flashlight on"} className="grid h-11 w-11 place-items-center rounded-full bg-black/50 text-white backdrop-blur">
            {torchOn ? <Flashlight className="h-5 w-5 text-carbs" /> : <FlashlightOff className="h-5 w-5" />}
          </button>
        )}
        {devices.length > 1 && (
          <button onClick={() => setDeviceIdx((i) => ((i ?? 0) + 1) % devices.length)} aria-label="Switch camera" className="grid h-11 w-11 place-items-center rounded-full bg-black/50 text-white backdrop-blur">
            <SwitchCamera className="h-5 w-5" />
          </button>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUpload(f);
          e.target.value = "";
        }}
      />
    </div>
  );
});

/** Upload helper button usable outside the camera view. */
export function UploadButton({ onFile, children, className, multiple }: { onFile: (f: File[]) => void; children: React.ReactNode; className?: string; multiple?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => ref.current?.click()}>{children}</button>
      <input ref={ref} type="file" accept="image/*" multiple={multiple} className="hidden" onChange={(e) => {
        const fs = Array.from(e.target.files ?? []);
        if (fs.length) onFile(fs);
        e.target.value = "";
      }} />
    </>
  );
}
