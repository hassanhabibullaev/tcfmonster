import { useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type CSSProperties, type Ref } from "react";
import { Button, Icon } from "../../../ui/ui.tsx";
import type { Lang } from "../../i18n.ts";
import { useRoomWords } from "./words.ts";
import { fmtTime } from "./hooks.ts";
export type PlayerHandle = {
    audio: HTMLAudioElement | null;
    seek: (t: number | ((duration: number) => number), play?: boolean) => void;
    toggle: () => void;
    play: () => void;
    pause: () => void;
};
export const RATE_MIN = 0.5, RATE_MAX = 2, RATE_STEP = 0.1;
const FETCH_WAIT_MS = 20000, LOAD_WAIT_MS = 15000, STALL_MS = 12000;
const RATE_KEY = "tcfm-rate";
const rateListeners = new Set<() => void>();
const clampRate = (r: number) => Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round(r * 10) / 10));
let rateNow = (() => { try {
    const r = Number(localStorage.getItem(RATE_KEY));
    return Number.isFinite(r) && r > 0 ? clampRate(r) : 1;
}
catch {
    return 1;
} })();
export function setRate(r: number) {
    rateNow = clampRate(r);
    try {
        if (rateNow === 1)
            localStorage.removeItem(RATE_KEY);
        else
            localStorage.setItem(RATE_KEY, String(rateNow));
    }
    catch { }
    rateListeners.forEach((f) => f());
}
export function useRate(): number {
    return useSyncExternalStore((f) => { rateListeners.add(f); return () => { rateListeners.delete(f); }; }, () => rateNow, () => 1);
}
export const rateLabel = (r: number, lang: Lang) => `${lang === "fr" ? String(r).replace(".", ",") : String(r)}×`;
export type PlayerProps = {
    src: string;
    resetKey: string;
    maxPlays: number | null;
    scrubber: boolean;
    autoplay: boolean;
    lang: Lang;
    locked?: boolean;
    onEnded?: () => void;
    onError?: () => void;
    onPlays?: (n: number) => void;
    preload?: "auto" | "none";
    ref?: Ref<PlayerHandle>;
};
export function Player({ src, resetKey, maxPlays, scrubber, autoplay, lang, locked = false, onEnded, onError, onPlays, preload = "auto", ref }: PlayerProps) {
    const w = useRoomWords(lang);
    const audio = useRef<HTMLAudioElement>(null);
    const [playing, setPlaying] = useState(false);
    const [t, setT] = useState(0);
    const [dur, setDur] = useState(0);
    const [plays, setPlays] = useState(0);
    const [ended, setEnded] = useState(false);
    const [failed, setFailed] = useState(false);
    const [tries, setTries] = useState(0);
    const [tap, setTap] = useState(false);
    const cb = useRef({ onEnded, onError, onPlays });
    cb.current = { onEnded, onError, onPlays };
    const chosen = useRate();
    const rate = locked ? 1 : chosen;
    useEffect(() => { const a = audio.current; if (a) {
        a.defaultPlaybackRate = rate;
        a.playbackRate = rate;
    } }, [rate]);
    const whole = src.startsWith("/media/");
    const [held, setHeld] = useState<{
        src: string;
        tries: number;
        url: string;
    } | null>(null);
    const url = !whole ? src : held && held.src === src && held.tries === tries ? held.url : null;
    const urlRef = useRef(url);
    urlRef.current = url;
    const [want, setWant] = useState(preload !== "none");
    const pending = useRef<null | (() => void)>(null);
    useEffect(() => { setWant(preload !== "none"); pending.current = null; }, [src, preload]);
    useEffect(() => {
        if (!whole || !want)
            return;
        let gone = false, made = "";
        const stop = new AbortController();
        const late = setTimeout(() => stop.abort(), FETCH_WAIT_MS);
        fetch(src, { signal: stop.signal })
            .then((r) => { if (!r.ok)
            throw new Error(String(r.status)); return r.blob(); })
            .then((b) => { if (gone)
            return; made = URL.createObjectURL(b); setHeld({ src, tries, url: made }); })
            .catch(() => { if (!gone)
            setHeld({ src, tries, url: src }); })
            .finally(() => clearTimeout(late));
        return () => { gone = true; clearTimeout(late); stop.abort(); if (made)
            URL.revokeObjectURL(made); };
    }, [src, whole, want, tries]);
    const retried = useRef("");
    const fail = () => {
        if (retried.current !== resetKey) {
            retried.current = resetKey;
            setTries((n) => n + 1);
            return;
        }
        setFailed(true);
        setPlaying(false);
        audio.current?.pause();
        cb.current.onError?.();
    };
    const failRef = useRef(fail);
    failRef.current = fail;
    const whenReady = (fn: () => void) => { if (url)
        fn();
    else {
        pending.current = fn;
        setWant(true);
    } };
    const exhausted = maxPlays !== null && plays >= maxPlays && !playing && (ended || t === 0);
    useEffect(() => {
        setPlaying(false);
        setT(0);
        setDur(0);
        setPlays(0);
        setEnded(false);
        setFailed(false);
        setTap(false);
        audio.current?.pause();
    }, [resetKey, tries]);
    useEffect(() => {
        const a = audio.current;
        if (!a || !url)
            return;
        a.load();
        const go = pending.current;
        pending.current = null;
        if (!go && !autoplay)
            return;
        const slow = setTimeout(() => { if (a.readyState < 1)
            failRef.current(); }, LOAD_WAIT_MS);
        if (go) {
            a.addEventListener("loadedmetadata", go, { once: true });
            return () => { clearTimeout(slow); a.removeEventListener("loadedmetadata", go); };
        }
        const id = setTimeout(() => { a.play().catch(refused); }, 350);
        return () => { clearTimeout(id); clearTimeout(slow); };
    }, [url, resetKey]);
    useEffect(() => {
        const a = audio.current;
        if (!a || !playing)
            return;
        let last = a.currentTime, since = Date.now();
        const id = setInterval(() => {
            if (a.currentTime !== last) {
                last = a.currentTime;
                since = Date.now();
            }
            else if (Date.now() - since > STALL_MS)
                failRef.current();
        }, 1000);
        return () => clearInterval(id);
    }, [playing, url]);
    useEffect(() => {
        const a = audio.current;
        if (!a || !playing)
            return;
        let raf = 0;
        const tick = () => { setT(a.currentTime); raf = requestAnimationFrame(tick); };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [playing]);
    useEffect(() => {
        const stop = () => audio.current?.pause();
        const onVis = () => { if (document.hidden)
            stop(); };
        document.addEventListener("visibilitychange", onVis);
        window.addEventListener("pagehide", stop);
        return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("pagehide", stop); stop(); };
    }, []);
    const refused = (e: unknown) => {
        const name = (e as {
            name?: string;
        } | null)?.name;
        if (name === "NotAllowedError")
            setTap(true);
        else if (name === "NotSupportedError")
            failRef.current();
    };
    const play = () => { const a = audio.current; if (!a || failed || exhausted)
        return; whenReady(() => { a.play().catch(refused); }); };
    const pause = () => { if (locked)
        return; audio.current?.pause(); };
    const toggle = () => { const a = audio.current; if (!a)
        return; if (a.paused)
        play();
    else
        pause(); };
    const seek = (to: number | ((duration: number) => number), go = true) => {
        const a = audio.current;
        if (!a || failed)
            return;
        const run = () => {
            const at = typeof to === "function" ? to(Number.isFinite(a.duration) ? a.duration : 0) : to;
            a.currentTime = Math.max(0, at);
            setT(a.currentTime);
            if (go)
                a.play().catch(() => { });
        };
        if (!url) {
            whenReady(run);
            return;
        }
        if (a.readyState >= 1)
            run();
        else {
            a.addEventListener("loadedmetadata", run, { once: true });
            a.load();
        }
    };
    useImperativeHandle(ref, () => ({ get audio() { return audio.current; }, seek, toggle, play, pause }));
    const pct = dur > 0 ? Math.min(100, (t / dur) * 100) : 0;
    const fill = { "--p": `${pct}%` } as CSSProperties;
    return (<div className="cr-player" data-locked={locked || undefined} data-failed={failed || undefined} data-tap={(tap && !playing) || undefined}>
      <audio ref={audio} src={url ?? undefined} preload={preload} onPlay={(e) => {
            setPlaying(true);
            setEnded(false);
            setTap(false);
            const a = e.currentTarget;
            if (a.currentTime < 0.3)
                setPlays((n) => { cb.current.onPlays?.(n + 1); return n + 1; });
            document.querySelectorAll("audio").forEach((x) => { if (x !== a)
                x.pause(); });
        }} onPause={() => setPlaying(false)} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onLoadedMetadata={(e) => { setDur(e.currentTarget.duration); e.currentTarget.playbackRate = rate; }} onDurationChange={(e) => setDur(e.currentTarget.duration)} onEnded={() => { setPlaying(false); setEnded(true); cb.current.onEnded?.(); }} onError={(e) => {
            if (!urlRef.current || e.currentTarget.getAttribute("src") !== urlRef.current)
                return;
            fail();
        }}/>
      <div className="cr-pill">
        {failed ? (<div className="cr-player-failed" role="status">
            <span>{w.audioUnavailable}</span>
            <Button size="sm" icon="refresh" onClick={() => setTries((n) => n + 1)}>{w.retry}</Button>
          </div>) : (<>
            <button type="button" className="cr-play" onClick={toggle} disabled={(locked && playing) || exhausted} aria-label={playing ? w.pause : w.play} aria-pressed={playing}>
              <Icon name={playing ? "pause" : "play"} size={16} className="icon-fill"/>
            </button>
            {scrubber ? (<input type="range" className="cr-scrub" style={fill} min={0} max={dur > 0 ? dur : Math.max(t, 1)} step="any" value={dur > 0 ? Math.min(t, dur) : t} aria-label={w.position} onChange={(e) => seek(Number(e.target.value), playing)}/>) : (<div className="cr-progress" aria-hidden="true"><i style={{ width: `${pct}%` }}/></div>)}
            {tap && !playing ? <span className="cr-player-tap" role="status">{w.tapToPlay}</span> : <span className="cr-player-times num">{fmtTime(t)} / {fmtTime(dur)}</span>}
            {!locked && <Speed lang={lang}/>}
          </>)}
      </div>
    </div>);
}
function Speed({ lang }: {
    lang: Lang;
}) {
    const w = useRoomWords(lang);
    const rate = useRate();
    const [open, setOpen] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open)
            return;
        const away = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node))
            setOpen(false); };
        const esc = (e: KeyboardEvent) => { if (e.key === "Escape") {
            e.stopPropagation();
            setOpen(false);
        } };
        document.addEventListener("pointerdown", away);
        document.addEventListener("keydown", esc, true);
        return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc, true); };
    }, [open]);
    const pct = ((rate - RATE_MIN) / (RATE_MAX - RATE_MIN)) * 100;
    return (<div className="cr-speed" ref={box}>
      <button type="button" className="cr-speed-btn num" data-changed={rate !== 1 || undefined} aria-expanded={open} aria-label={`${w.speed} · ${rateLabel(rate, lang)}`} title={w.speed} onClick={() => setOpen((o) => !o)}>
        {rateLabel(rate, lang)}
      </button>
      {open && (<div className="cr-speed-pop" role="group" aria-label={w.speed}>
          <div className="cr-speed-head"><span>{w.speed}</span><b className="num">{rateLabel(rate, lang)}</b></div>
          <input type="range" className="cr-scrub cr-speed-range" min={RATE_MIN} max={RATE_MAX} step={RATE_STEP} value={rate} style={{ "--p": `${pct}%` } as CSSProperties} aria-label={w.speed} aria-valuetext={rateLabel(rate, lang)} onChange={(e) => setRate(Number(e.target.value))} autoFocus/>
          <div className="cr-speed-ends num" aria-hidden="true"><span>{rateLabel(RATE_MIN, lang)}</span><span>{rateLabel(RATE_MAX, lang)}</span></div>
          <button type="button" className="cr-speed-reset" disabled={rate === 1} onClick={() => setRate(1)}>{w.speedReset}</button>
        </div>)}
    </div>);
}
