"use client";
import { useState } from "react";
import { IconCamera, IconCheck, IconPin } from "@/components/ui/icons";
import { Stamp, Strip } from "@/components/ui/kit";
import { DecryptText, useNow } from "@/components/ui/live";
import { api } from "@/lib/client/api";
import { cpLabel } from "@/lib/game/format";
import type { Banner, TeamView } from "@/lib/types";
import { BannerStrip } from "./Banner";
import { huntToken, QrScanner } from "./QrScanner";
import type { Flash } from "./TeamApp";

type CView = Extract<TeamView, { kind: "clue" }>;

export function CluePanel({ view, flash }: { view: CView; flash: Flash | null }) {
  const c = view.clue;
  const now = useNow(1000);
  const fresh = !!flash && now - flash.at < 8000 && !view.banner;
  const [nudge, setNudge] = useState<string | null>(c.nudge);
  const [open, setOpen] = useState(!!c.nudge);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState<string | null>(null);

  const toggleNudge = async () => {
    if (open) return setOpen(false);
    setOpen(true);
    if (nudge || c.clue === null) return;
    setLoading(true);
    const r = await api<{ nudge: string }>("/api/team/hint", { body: { clue: c.clue } });
    setLoading(false);
    if (r.ok) setNudge(r.nudge);
    else setErr(r.message);
  };

  return (
    <div>
      <BannerStrip banner={view.banner} />
      {fresh && (
        <div style={{ margin: "22px 0 6px", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }} role="status">
          <Stamp animate size={30}>
            Verified
          </Stamp>
          <span className="t-meta" style={{ color: "var(--color-verified)" }}>
            <IconCheck size={14} style={{ verticalAlign: "-2px" }} /> Verified — {flash!.marks > 0 ? `+${flash!.marks}` : "clue unlocked"}
          </span>
        </div>
      )}

      <section className="card" style={{ marginTop: 22, position: "relative", padding: "26px 16px 14px" }} aria-labelledby="clue-meta">
        <span className="tape t-meta" style={{ position: "absolute", top: -12, left: 14, fontSize: 11 }}>
          {c.clue !== null ? `Clue ${String(c.clue).padStart(2, "0")} · ${c.title}` : c.title}
        </span>
        <p id="clue-meta" className="t-meta" style={{ margin: "0 0 10px", color: "var(--color-graphite)" }}>
          Next location · Decrypted
        </p>
        <p className="t-riddle" style={{ margin: 0 }}>
          &ldquo;<DecryptText text={c.riddle} run={fresh} />&rdquo;
        </p>
        {c.hasNudge && (
          <>
            <div className="perf" style={{ margin: "16px -16px 10px" }} aria-hidden />
            <button
              type="button"
              onClick={toggleNudge}
              aria-expanded={open}
              aria-controls="nudge"
              className="t-meta"
              style={{ background: "none", border: 0, padding: "12px 0", minHeight: 48, display: "flex", alignItems: "center", gap: 8 }}
            >
              <span aria-hidden style={{ display: "inline-block", transform: open ? "rotate(90deg)" : "none", transition: "transform 160ms" }}>
                ▸
              </span>
              Need a nudge?
            </button>
            {open && (
              <div id="nudge" className="anim-slide" style={{ paddingBottom: 6 }}>
                {loading ? <span className="t-meta anim-blink">Fetching…</span> : nudge ? <p style={{ margin: 0 }}>{nudge}</p> : <p style={{ margin: 0 }}>{err}</p>}
              </div>
            )}
          </>
        )}
      </section>

      <p style={{ margin: "22px 0 14px", fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}>
        <IconPin size={18} /> Go there. Find the QR for {cpLabel(c.nextOrder)}.
      </p>
      <button className="btn btn-ink" type="button" onClick={() => { setScanMsg(null); setScanning(true); }}>
        I&apos;m at the next QR — scan it <IconCamera />
      </button>
      {scanMsg && (
        <div style={{ marginTop: 14 }}>
          <Strip tone="error" live>
            {scanMsg}
          </Strip>
        </div>
      )}
      <p className="t-meta" style={{ margin: "12px 0 0", color: "var(--color-graphite)" }}>
        Or point your phone&apos;s camera app at the QR card — it opens this page by itself.
      </p>
      {scanning && (
        <QrScanner
          title={`Scan the ${cpLabel(c.nextOrder)} card`}
          hint="Point at the checkpoint's QR card — it unlocks by itself."
          onClose={() => setScanning(false)}
          onResult={(text) => {
            const tok = huntToken(text);
            if (tok) {
              // full load on purpose: /s/:token is rewritten at the edge and sets the arrival server-side
              // eslint-disable-next-line @next/next/no-location-assign-relative-destination
              window.location.assign(`${window.location.origin}/s/${tok}`);
              return;
            }
            setScanning(false);
            setScanMsg(`That QR isn't a hunt checkpoint card. It says: "${text.slice(0, 120)}"`);
          }}
        />
      )}
    </div>
  );
}

export function StartPanel({ banner, autoScan = false }: { banner: Banner; autoScan?: boolean }) {
  const [scanning, setScanning] = useState(autoScan);
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  return (
    <div>
      <BannerStrip banner={banner} />
      <div className="t-numeral" style={{ marginTop: 20 }}>
        {cpLabel(1)}
      </div>
      <p style={{ margin: "14px 0 0", fontSize: 19, fontWeight: 600 }}>You&apos;re logged in.</p>
      <p style={{ margin: "8px 0 0" }}>Scan the {cpLabel(1)} QR at the registration desk to begin. Stay with your team.</p>
      <button className="btn btn-ink" type="button" style={{ marginTop: 18 }} onClick={() => { setScanMsg(null); setScanning(true); }}>
        Scan the {cpLabel(1)} QR <IconCamera />
      </button>
      {scanMsg && (
        <div style={{ marginTop: 14 }}>
          <Strip tone="error" live>
            {scanMsg}
          </Strip>
        </div>
      )}
      <p className="t-meta" style={{ margin: "12px 0 0", color: "var(--color-graphite)" }}>
        Or use your phone&apos;s camera app on any checkpoint card.
      </p>
      {scanning && (
        <QrScanner
          title={`Scan the ${cpLabel(1)} card`}
          hint="Point at the QR card at the registration desk."
          onClose={() => setScanning(false)}
          onResult={(text) => {
            const tok = huntToken(text);
            if (tok) {
              // full load on purpose: /s/:token is rewritten at the edge and sets the arrival server-side
              // eslint-disable-next-line @next/next/no-location-assign-relative-destination
              window.location.assign(`${window.location.origin}/s/${tok}`);
              return;
            }
            setScanning(false);
            setScanMsg(`That QR isn't a hunt checkpoint card. It says: "${text.slice(0, 120)}"`);
          }}
        />
      )}
    </div>
  );
}
