"use client";
import { useEffect, useRef, useState } from "react";
import { IconCamera, IconCross } from "@/components/ui/icons";

/**
 * In-app QR scanner. A web page cannot launch the phone's own camera app, so this opens the
 * camera inside the page (getUserMedia) and decodes with the browser's BarcodeDetector when it
 * exists (Chrome / Android), else with jsQR loaded on demand (iPhone Safari). If the camera is
 * blocked, "Take a photo instead" opens the native camera via a file input and decodes the photo.
 */
type Detect = (src: CanvasImageSource & { width?: number; height?: number; videoWidth?: number; videoHeight?: number }) => Promise<string | null>;
interface BarcodeDetectorLike {
  detect(src: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type BDCtor = (new (o: { formats: string[] }) => BarcodeDetectorLike) & { getSupportedFormats?: () => Promise<string[]> };

async function makeDetector(): Promise<Detect> {
  const BD = (window as unknown as { BarcodeDetector?: BDCtor }).BarcodeDetector;
  if (BD) {
    try {
      const formats = BD.getSupportedFormats ? await BD.getSupportedFormats() : ["qr_code"];
      if (formats.includes("qr_code")) {
        const d = new BD({ formats: ["qr_code"] });
        return async (src) => (await d.detect(src))[0]?.rawValue ?? null;
      }
    } catch {
      /* fall through to jsQR */
    }
  }
  const jsQR = (await import("jsqr")).default;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d", { willReadFrequently: true });
  return async (src) => {
    const w = src.videoWidth || src.width || 0;
    const h = src.videoHeight || src.height || 0;
    if (!w || !h || !ctx) return null;
    const scale = Math.min(1, 720 / Math.max(w, h));
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    ctx.drawImage(src, 0, 0, c.width, c.height);
    const img = ctx.getImageData(0, 0, c.width, c.height);
    return jsQR(img.data, c.width, c.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
  };
}

export function QrScanner({ title, hint, onResult, onClose }: { title: string; hint: string; onResult: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "scanning" | "denied" | "nocamera" | "photo-fail">("starting");
  const detector = useRef<Promise<Detect> | null>(null);
  const done = useRef(false);

  const finish = (text: string) => {
    if (done.current) return;
    done.current = true;
    try {
      navigator.vibrate?.(40);
    } catch {
      /* ignore */
    }
    onResult(text.trim());
  };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    detector.current = makeDetector();
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setState("nocamera");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } catch (e) {
        setState((e as Error)?.name === "NotAllowedError" ? "denied" : "nocamera");
        return;
      }
      if (stop || !video.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      video.current.srcObject = stream;
      await video.current.play().catch(() => undefined);
      setState("scanning");
      const detect = await detector.current!;
      const loop = async () => {
        if (stop || done.current) return;
        try {
          const v = video.current;
          if (v && v.readyState >= 2) {
            const text = await detect(v);
            if (text) return finish(text);
          }
        } catch {
          /* keep trying */
        }
        timer = setTimeout(loop, 200);
      };
      void loop();
    })();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fromPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bmp = await createImageBitmap(file);
      const detect = await (detector.current ?? makeDetector());
      const text = await detect(bmp as unknown as CanvasImageSource & { width: number; height: number });
      if (text) finish(text);
      else setState("photo-fail");
    } catch {
      setState("photo-fail");
    }
  };

  return (
    <div className="scanner" role="dialog" aria-modal="true" aria-label={title}>
      <div className="scanner-top">
        <span className="t-meta">{title}</span>
        <button type="button" className="scanner-close" onClick={onClose} aria-label="Close scanner">
          <IconCross size={20} />
        </button>
      </div>
      <div className="scanner-view">
        <video ref={video} playsInline muted autoPlay className="scanner-video" />
        <div className="scanner-frame" aria-hidden>
          <i />
          <i />
          <i />
          <i />
          {state === "scanning" && <span className="scanner-line" />}
        </div>
      </div>
      <div className="scanner-bottom">
        {state === "starting" && <p className="t-meta anim-blink">Starting camera…</p>}
        {state === "scanning" && <p style={{ margin: 0, fontWeight: 600 }}>{hint}</p>}
        {state === "denied" && (
          <p style={{ margin: 0 }}>
            <strong>Camera blocked.</strong> Allow camera for this site (tap the lock icon in the address bar), or take a photo of the QR below.
          </p>
        )}
        {state === "nocamera" && <p style={{ margin: 0 }}>This browser can&apos;t open the camera here. Take a photo of the QR instead.</p>}
        {state === "photo-fail" && <p style={{ margin: 0 }}>Couldn&apos;t read a QR in that photo. Hold steady, fill the frame with the QR and try again.</p>}
        <label className="btn btn-paper" style={{ marginTop: 14, cursor: "pointer" }}>
          <span>Take a photo instead</span>
          <IconCamera />
          <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => void fromPhoto(e.target.files?.[0])} />
        </label>
      </div>
    </div>
  );
}

/** If the text is one of this hunt's checkpoint links, return its token. */
export function huntToken(text: string): string | null {
  const m = /\/s\/([0-9A-Za-z]{4,16})(?:[/?#]|$)/.exec(text.trim());
  return m?.[1] ?? null;
}
