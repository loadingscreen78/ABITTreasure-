"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, vibrate } from "@/lib/client/api";
import type { SubmitResult, TeamView } from "@/lib/types";
import { TeamShell } from "./TeamShell";
import { LoginPanel } from "./LoginPanel";
import { QuestionPanel } from "./QuestionPanel";
import { CluePanel, StartPanel } from "./CluePanel";
import { FinishPanel } from "./FinishPanel";
import { GatePanel, MessagePanel } from "./GatePanel";
import { Strip } from "@/components/ui/kit";
import { LaunchOverlay } from "@/components/ui/Launch";

export interface Flash {
  marks: number;
  at: number;
}

type Net = "ok" | "retrying" | "offline";

function tokenFromPath(): string | null {
  const m = /^\/s\/([0-9A-Za-z]{4,16})\/?$/.exec(window.location.pathname);
  return m?.[1] ?? null;
}

/** The whole team-facing flow. All state comes from the server; nothing secret ships in this bundle. */
function Hero() {
  return (
    <div style={{ paddingTop: 10 }}>
      <h1 className="t-display" style={{ margin: "0 0 8px" }}>
        Tech
        <br />
        Treasure
        <br />
        Hunt
      </h1>
      <p style={{ margin: "0 0 16px", fontWeight: 500 }}>Decode • Discover • Win!</p>
      <hr className="rule-2" style={{ width: 72 }} />
    </div>
  );
}

export default function TeamApp({ mode }: { mode: "scan" | "play" | "finish" }) {
  const [view, setView] = useState<TeamView | null>(null);
  const [skew, setSkew] = useState(0);
  const [net, setNet] = useState<Net>("ok");
  const [flash, setFlash] = useState<Flash | null>(null);
  const [punching, setPunching] = useState<number | null>(null);
  const lastCleared = useRef<number | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [launch, setLaunch] = useState<string | null>(null);
  const waiting = useRef(false);
  const lastScore = useRef<number | null>(null);
  const [gained, setGained] = useState<{ n: number; at: number } | null>(null);
  // bumps when "Scan the first QR" is tapped: the start screen remounts with its scanner open
  const [scanReq, setScanReq] = useState(0);

  const accept = useCallback((v: TeamView) => {
    // START pressed: the server sends a future start time → play the launch countdown.
    if (v.kind === "gate" && v.gate === "NOT_STARTED" && v.startsAt) {
      const until = new Date(v.startsAt).getTime() - (new Date(v.header.serverNow).getTime());
      if (until > 0 && until < 5 * 60_000) setLaunch(v.startsAt);
    }
    // The phone was waiting but missed the countdown (short countdown, phone asleep): still show "the hunt is live".
    if (waiting.current && v.kind === "start" && v.header.startedAt) {
      const since = new Date(v.header.serverNow).getTime() - new Date(v.header.startedAt).getTime();
      if (since >= 0 && since < 20_000) setLaunch((cur) => cur ?? v.header.startedAt);
    }
    waiting.current = v.kind === "gate" && v.gate === "NOT_STARTED";
    if ("header" in v && v.header) {
      setSkew(new Date(v.header.serverNow).getTime() - Date.now());
      const prev = lastCleared.current;
      if (prev !== null && v.header.cleared > prev) {
        setPunching(v.header.cleared);
        setTimeout(() => setPunching(null), 320);
      }
      lastCleared.current = v.header.cleared;
      const prevScore = lastScore.current;
      if (prevScore !== null && v.header.score > prevScore) setGained({ n: Math.round((v.header.score - prevScore) * 100) / 100, at: Date.now() });
      lastScore.current = v.header.score;
    }
    setView(v);
  }, []);

  const load = useCallback(async () => {
    const t = mode === "scan" ? tokenFromPath() : null;
    const onRetry = () => setNet("retrying");
    const r =
      mode === "scan"
        ? t
          ? await api<{ view: TeamView }>("/api/team/scan", { body: { token: t }, onRetry })
          : ({ ok: true, view: { kind: "invalid" } } as const)
        : await api<{ view: TeamView }>("/api/team/state", { onRetry });
    setToken(t);
    if (r.ok) {
      setNet("ok");
      accept(r.view);
    } else {
      setNet("offline");
      if (r.view) accept(r.view as TeamView);
    }
  }, [mode, accept]);

  useEffect(() => {
    // Deferred one tick so the first paint (shell + "Reading checkpoint…") is never blocked.
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load]);

  // Waiting states poll; every state refreshes when the phone comes back to the foreground.
  const kind = view?.kind;
  const gate = view?.kind === "gate" ? view.gate : null;
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVis);
    let id: ReturnType<typeof setInterval> | undefined;
    if (gate === "NOT_STARTED" || gate === "PAUSED") id = setInterval(() => void load(), 3000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      if (id) clearInterval(id);
    };
  }, [kind, gate, load]);

  const onSubmitted = useCallback(
    (result: SubmitResult, next: TeamView) => {
      if (result.outcome === "CORRECT") {
        vibrate(30);
        setFlash({ marks: result.marks ?? 0, at: Date.now() });
      }
      accept(next);
    },
    [accept],
  );

  const header = view && "header" in view ? view.header : null;

  let body: React.ReactNode;
  if (!view) {
    // Static first paint: the brand title is in the prerendered HTML, so the page paints
    // its largest element before any JS or API call finishes (LCP), and height is reserved (CLS).
    body = (
      <div>
        <p className="t-meta anim-blink" style={{ marginTop: 18 }}>{net === "retrying" ? "Weak signal — retrying…" : "Reading checkpoint…"}</p>
        {net === "offline" && (
          <button className="btn btn-ink" style={{ marginTop: 20 }} onClick={() => void load()}>
            Retry <span aria-hidden>→</span>
          </button>
        )}
      </div>
    );
  } else {
    switch (view.kind) {
      case "login":
        body = <LoginPanel cp={view.cp} reason={view.reason} token={token} onLoggedIn={() => void load()} />;
        break;
      case "question":
        body = <QuestionPanel key={view.question.id} view={view} skewMs={skew} flash={flash} onSubmitted={onSubmitted} onView={accept} />;
        break;
      case "clue":
        body = <CluePanel view={view} flash={flash} />;
        break;
      case "start":
        body = <StartPanel key={`start-${scanReq}`} banner={view.banner} autoScan={scanReq > 0} />;
        break;
      case "finished":
        return <FinishPanel view={view} />;
      case "gate":
        body = <GatePanel view={view} skewMs={skew} onTick={() => void load()} />;
        break;
      case "setup":
        body = <MessagePanel title="Warming up" text="Event system is warming up, please ask a volunteer." onRetry={() => void load()} />;
        break;
      case "invalid":
        body = <MessagePanel title="Unknown QR" text="This QR code isn't part of the hunt, or it has been replaced. Ask a volunteer." />;
        break;
      case "error":
        body = <MessagePanel title="Hold on" text={view.message} onRetry={() => void load()} />;
        break;
    }
  }

  return (
    <TeamShell header={header} skewMs={skew} punching={punching} gained={gained}>
      {launch && (
        <LaunchOverlay
          startsAt={launch}
          skewMs={skew}
          holdMs={45_000}
          note="Go! Scan the first QR — CP—01 at the registration desk."
          action={{
            label: "Scan the first QR",
            onClick: () => {
              setLaunch(null);
              setScanReq((n) => n + 1);
            },
          }}
          onZero={() => void load()}
          onDone={() => setLaunch(null)}
        />
      )}
      {net !== "ok" && view && (
        <div style={{ marginTop: 12 }}>
          <Strip tone={net === "offline" ? "error" : "note"} live>
            <span className="t-meta">{net === "offline" ? "Weak signal — tap Retry when you have coverage." : "Weak signal — retrying…"}</span>
            {net === "offline" && (
              <button className="btn btn-paper btn-sm" style={{ marginTop: 10 }} onClick={() => void load()}>
                Retry
              </button>
            )}
          </Strip>
        </div>
      )}
      {/* One persistent hero node for loading + login: the static HTML paints it first (LCP). */}
      {(!view || view.kind === "login") && <Hero />}
      {body}
    </TeamShell>
  );
}
