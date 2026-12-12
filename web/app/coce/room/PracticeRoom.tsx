import { cached } from "../../api-cache.ts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Chip, Icon, Sheet } from "../../../ui/ui.tsx";
import { isFresh, localDay } from "../../../../shared/exams.ts";
import type { Lang } from "../../i18n.ts";
import { LEVELS, type Level } from "../../../../shared/progress.ts";
import { loadLevel, loadSeries, numberOf, type Key, type Question, type Section } from "../bank.ts";
import { fixedToRetry, useLevel, useSection, useSeries } from "../store.ts";
import { Shell, Switch, type Progress } from "./Shell.tsx";
import { Player, type PlayerHandle } from "./Player.tsx";
import { Transcript } from "./Transcript.tsx";
import { Caution, Fold, Hint, MiniSeg, Panel, PanelBar } from "./Passage.tsx";
import { Options } from "./Options.tsx";
import { Feedback } from "./Feedback.tsx";
import { Picker, type PickTone } from "./Picker.tsx";
import { Rail, Strip, type RailHandle } from "./Rail.tsx";
import { useFlash, useKeys, useOnline, usePhone } from "./hooks.ts";
import { playAnswerTone } from "./sound.ts";
import { useRoomWords } from "./words.ts";
import { QuickMode } from "./QuickMode.tsx";
import { api, ApiError } from "../../api.ts";
import { useToast } from "../../main.tsx";
export type Help = {
    navNear?: boolean;
    co?: {
        transcript?: boolean;
        hint?: boolean;
        english?: boolean;
        autoplay?: boolean;
        optionsEn?: boolean;
    };
    ce?: {
        hint?: boolean;
        english?: boolean;
        optionsEn?: boolean;
    };
};
export type PracticeRoomProps = {
    section: Section;
    level: Level;
    lang: Lang;
    onExit: () => void;
    settings?: Help | null;
    onSettings?: (help: Help) => void;
    start?: number | null;
    show?: Tone[] | null;
    series?: number | null;
    wrong?: boolean;
};
export type Tone = "grey" | "green" | "red" | "amber";
export const TONES: Tone[] = ["grey", "green", "red", "amber"];
type Local = {
    qid: string;
    chosen: Key | null;
    retrying: boolean;
};
export function PracticeRoom({ section, level, lang, onExit, settings, onSettings, start: startAt, show, series = null, wrong = false }: PracticeRoomProps) {
    const w = useRoomWords(lang);
    const sectionLevels = useSection(section).levels;
    const loaded = sectionLevels !== null;
    const levelsNow = useRef(sectionLevels);
    levelsNow.current = sectionLevels;
    const multi = !!series || wrong;
    const online = useOnline();
    const phone = usePhone();
    const [questions, setQuestions] = useState<Question[] | null | "failed">(null);
    const levelStore = useLevel(section, level);
    const seriesStore = useSeries(section, series ?? 0, multi && Array.isArray(questions) ? questions : null);
    const store = multi ? seriesStore : levelStore;
    const [tries, setTries] = useState(0);
    const [idx, setIdx] = useState<number | null>(null);
    const [local, setLocal] = useState<Local | null>(null);
    const [help, setHelp] = useState<Help>(() => settings ?? {});
    const [picker, setPicker] = useState(false);
    const [resetOpen, setResetOpen] = useState(false);
    const [restartOpen, setRestartOpen] = useState(false);
    const player = useRef<PlayerHandle | null>(null);
    const rail = useRef<RailHandle>(null);
    const openedAt = useRef(Date.now());
    const saved = useFlash(store.synced);
    const say = useToast();
    const [reported, setReported] = useState<Set<string>>(() => new Set());
    const [reportOpen, setReportOpen] = useState(false);
    const [moreOpen, setMoreOpen] = useState(false);
    const [message, setMessage] = useState("");
    const [sending, setSending] = useState(false);
    const [filter, setFilter] = useState<Tone[] | null>(null);
    const [list, setList] = useState<number[] | null>(null);
    const [filterOpen, setFilterOpen] = useState(false);
    const [draft, setDraft] = useState<Tone[]>([]);
    const [quick, setQuick] = useState<"off" | "loading" | "on">("off");
    useEffect(() => {
        let alive = true;
        setQuestions(null);
        if (wrong && !loaded)
            return;
        const load = wrong
            ? Promise.all(LEVELS.map((l) => loadLevel(section, l))).then((files) => files.flat().filter((x) => levelsNow.current?.[x.level]?.q[x.id]?.s === "red"))
            : series ? loadSeries(section, series) : loadLevel(section, level);
        load.then((qs) => { if (!alive)
            return; if (wrong && !qs.length) {
            onExit();
            return;
        } setQuestions(qs); }).catch(() => { if (alive)
            setQuestions("failed"); });
        return () => { alive = false; };
    }, [section, level, series, wrong, tries, wrong && loaded]);
    useEffect(() => {
        let alive = true;
        setReported(new Set());
        Promise.all((multi ? LEVELS : [level]).map((l) => cached<{
            ids: string[];
        }>(`/disputes?section=${section}&level=${l}`, 24 * 3600000).then((r) => r.ids, () => [] as string[])))
            .then((all) => { if (alive)
            setReported(new Set(all.flat())); });
        return () => { alive = false; };
    }, [section, level, multi]);
    const qs = questions && questions !== "failed" ? questions : null;
    useEffect(() => {
        if (!qs || !loaded || idx !== null)
            return;
        if (wrong) {
            setIdx(0);
            return;
        }
        if (startAt && startAt >= 1 && startAt <= qs.length) {
            setIdx(startAt - 1);
            return;
        }
        if (show?.length) {
            const only = qs.map((x, i) => (show.includes(store.state.q[x.id]?.s ?? "grey") ? i : -1)).filter((i) => i >= 0);
            if (only.length && only.length < qs.length) {
                setFilter(show);
                setList(only);
                setIdx(only[0]);
                return;
            }
        }
        const from = Math.max(0, (store.state.pos ?? 1) - 1);
        const grey = (i: number) => !store.state.q[qs[i].id];
        let start = -1;
        for (let k = 0; k < qs.length; k++) {
            const i = (from + k) % qs.length;
            if (grey(i)) {
                start = i;
                break;
            }
        }
        setIdx(start >= 0 ? start : Math.min(from, qs.length - 1));
    }, [qs, loaded, idx, store.state, startAt]);
    const q = qs && idx !== null ? qs[idx] : null;
    const n = (idx ?? 0) + 1;
    const total = qs?.length ?? 0;
    const at = list && idx !== null ? list.indexOf(idx) : -1;
    const only = useMemo(() => list?.map((i) => i + 1) ?? null, [list]);
    useEffect(() => {
        if (!q)
            return;
        setLocal({ qid: q.id, chosen: null, retrying: false });
        openedAt.current = Date.now();
        store.setPos(n);
    }, [q?.id]);
    const entry = q ? store.state.q[q.id] : undefined;
    const colour = entry?.s ?? "grey";
    const retrying = local?.qid === q?.id && local?.retrying;
    const chosen: Key | null = local?.qid === q?.id && local?.chosen ? local.chosen : retrying ? null : (entry?.a ?? null);
    const answered = chosen !== null;
    const canRetry = colour === "red" && !retrying && answered;
    const h = section === "co" ? (help.co ?? {}) : (help.ce ?? {});
    const english = !!h.english;
    const hint = !!h.hint;
    const transcript = section === "co" && !!help.co?.transcript;
    const autoplay = section === "co" && !!help.co?.autoplay;
    const navNear = !!help.navNear;
    const setSwitch = (key: "transcript" | "hint" | "english" | "autoplay", v: boolean) => {
        const next: Help = { ...help, [section]: { ...(section === "co" ? help.co : help.ce), [key]: v } };
        setHelp(next);
        onSettings?.(next);
    };
    const pick = useCallback((key: Key) => {
        if (!q || answered)
            return;
        store.answer(q, key, (Date.now() - openedAt.current) / 1000);
        setLocal({ qid: q.id, chosen: key, retrying: false });
        playAnswerTone(key === q.answer);
    }, [q, answered, store]);
    const go = useCallback((i: number) => { if (qs && i >= 0 && i < qs.length)
        setIdx(i); }, [qs]);
    const neighbour = useCallback((dir: 1 | -1): number | null => {
        if (!qs || idx === null)
            return null;
        if (!list) {
            const i = idx + dir;
            return i >= 0 && i < qs.length ? i : null;
        }
        const j = dir === 1 ? list.find((i) => i > idx) : [...list].reverse().find((i) => i < idx);
        return j ?? null;
    }, [qs, idx, list]);
    const next = useCallback(() => { const i = neighbour(1); if (i === null)
        onExit();
    else
        go(i); }, [neighbour, go, onExit]);
    const prev = useCallback(() => { const i = neighbour(-1); if (i !== null)
        go(i); }, [neighbour, go]);
    const toneOf = useCallback((i: number): Tone => (qs ? store.state.q[qs[i]?.id]?.s ?? "grey" : "grey"), [qs, store.state]);
    const openFilter = () => { setDraft(filter ?? []); setFilterOpen(true); };
    const applyFilter = (colours: Tone[]) => {
        setFilterOpen(false);
        if (!qs)
            return;
        const picked = qs.map((_, i) => (colours.includes(toneOf(i)) ? i : -1)).filter((i) => i >= 0);
        if (!colours.length || colours.length === TONES.length || !picked.length) {
            setFilter(null);
            setList(null);
            return;
        }
        setFilter(colours);
        setList(picked);
        if (idx === null || !picked.includes(idx))
            setIdx(picked.find((i) => i >= (idx ?? 0)) ?? picked[0]);
    };
    const openQuick = () => { setQuick("loading"); setTimeout(() => setQuick((v) => (v === "loading" ? "on" : v)), 450); };
    const retry = () => { if (q)
        setLocal({ qid: q.id, chosen: null, retrying: true }); };
    const openReport = () => { setMessage(""); setReportOpen(true); };
    const sendReport = async () => {
        if (!q || !message.trim() || sending)
            return;
        setSending(true);
        try {
            const at = multi ? { level: q.level, n: Math.max(1, numberOf(await loadLevel(section, q.level), q.id)) } : { level, n };
            await api("/disputes", { section, ...at, questionId: q.id, message: message.trim() });
            setReported((s) => new Set(s).add(q.id));
            setReportOpen(false);
            say(w.reportSent);
        }
        catch (e) {
            say(e instanceof ApiError && e.data?.error === "daily_cap" ? w.reportCap : w.reportFailed, "bad");
        }
        finally {
            setSending(false);
        }
    };
    useKeys(!!q && quick === "off" && !filterOpen, {
        digit: (d) => { const o = q?.options[d - 1]; if (o && !answered)
            pick(o.key); },
        enter: () => { if (answered)
            next(); },
        space: section === "co" ? () => player.current?.toggle() : undefined,
        esc: onExit,
        left: prev,
        right: () => { if (answered)
            next(); },
    });
    const today = localDay();
    const fresh = useCallback((k: number) => isFresh(qs?.[k - 1]?.added, today), [qs, today]);
    const tone = useCallback((k: number): PickTone => { const e = qs ? store.state.q[qs[k - 1]?.id] : undefined; return e ? e.s : "grey"; }, [qs, store.state]);
    const all = useMemo(() => {
        const c = { green: 0, amber: 0, red: 0 };
        for (const x of qs ?? []) {
            const e = store.state.q[x.id];
            if (e)
                c[e.s]++;
        }
        return c;
    }, [qs, store.state]);
    const parts = useMemo(() => {
        if (!list || !qs)
            return all;
        const c = { green: 0, amber: 0, red: 0 };
        for (const i of list) {
            const e = store.state.q[qs[i].id];
            if (e)
                c[e.s]++;
        }
        return c;
    }, [all, list, qs, store.state]);
    const where = wrong ? w.wrongOnes : series ? w.seriesN(series) : level;
    const title = useMemo(() => <span className="cr-title-text">{w[section]} · {where}{series ? ` · ${w.freePractice}` : ""}</span>, [section, where, series, w]);
    const progress = (nn: number, tt: number): Progress => ({
        n: nn, total: tt, parts,
        onOpen: () => (phone ? setPicker(true) : rail.current?.focus()),
        label: tt ? `${w.questionOf(nn, tt)} · ${w.legend.green} ${parts.green} · ${w.legend.amber} ${parts.amber} · ${w.legend.red} ${parts.red} · ${w.legend.grey} ${tt - parts.green - parts.amber - parts.red}` : "",
        popup: phone,
    });
    if (questions === "failed") {
        return (<Shell mode="practice" section={section} lang={lang} onBack={onExit} backLabel={w.back} title={title} progress={progress(0, 0)} left={null} right={<div className="cr-band bad"><span>{w.loadFailed}</span><Button size="sm" icon="refresh" onClick={() => setTries((t) => t + 1)}>{w.retry}</Button></div>} foot={null}/>);
    }
    if (!q || quick === "loading") {
        return (<Shell mode="practice" section={section} lang={lang} onBack={onExit} backLabel={w.back} title={title} progress={progress(0, total)} left={<div className="skeleton tall"/>} right={<div className="skeleton tall"/>} foot={null}/>);
    }
    const langSeg = <MiniSeg value={english ? "en" : "fr"} options={[["fr", "FR"], ["en", "EN"]]} onChange={(v) => setSwitch("english", v === "en")} label={w.english}/>;
    const left = section === "co" && phone ? (<>
      <PanelBar><span className="spacer"/>{langSeg}</PanelBar>
      <Player ref={player} src={q.audio ?? ""} resetKey={q.id} maxPlays={null} scrubber autoplay={autoplay} lang={lang}/>
      <Caution caution={q.caution} lang={lang}/>
      {q.image && <img className="cr-picture cr-picture-top" src={q.image} alt=""/>}
      <div className="cr-text cr-folds">
        <Fold title={w.transcript} open={transcript} onToggle={(v) => setSwitch("transcript", v)} disabled={!q.transcript}>
          <Transcript text={q.transcript} textEn={q.transcriptEn} words={q.words} segments={q.segments} english={english} lang={lang} player={player} optionsEn={q.options.map((o) => o.textEn)}/>
        </Fold>
        <Fold title={w.hint} open={hint} onToggle={(v) => setSwitch("hint", v)} disabled={!q.hint}>
          <Hint hint={q.hint} english={english} lang={lang}/>
        </Fold>
      </div>
    </>) : section === "co" ? (<>
      <Player ref={player} src={q.audio ?? ""} resetKey={q.id} maxPlays={null} scrubber autoplay={autoplay} lang={lang}/>
      <Caution caution={q.caution} lang={lang}/>
      <PanelBar>
        <Switch label={w.autoplay} on={autoplay} onChange={(v) => setSwitch("autoplay", v)}/>
        <Switch label={w.transcript} on={transcript} onChange={(v) => setSwitch("transcript", v)}/>
        <Switch label={w.shortHint} on={hint} disabled={!q.hint} onChange={(v) => setSwitch("hint", v)}/>
        {langSeg}
      </PanelBar>
      <div className="cr-text">
        {q.image && <img className="cr-picture" src={q.image} alt=""/>}
        {transcript && <Transcript text={q.transcript} textEn={q.transcriptEn} words={q.words} segments={q.segments} english={english} lang={lang} player={player} optionsEn={q.options.map((o) => o.textEn)}/>}
        {hint && <Hint hint={q.hint} english={english} lang={lang}/>}
      </div>
    </>) : (<Panel text={q.passage} textEn={q.passageEn} hint={q.hint} showHint={hint} english={english} onShowHint={(v) => setSwitch("hint", v)} onEnglish={(v) => setSwitch("english", v)} highlight={answered ? q.keySentence : null} highlightEn={answered ? q.keySentenceEn : null} lang={lang}/>);
    const right = (<>
      <div className="cr-stem">
        {isFresh(q.added, localDay()) && <span className="cr-added"><Chip tone="fresh">{w.added}</Chip></span>}
        {fixedToRetry(store.state, section, multi ? q.level : level, q.id) && <p className="cr-fixed" role="note">{w.fixedRetry}</p>}
        <p><span lang="fr">{q.stem}</span>{english && q.stemEn && <span className="cr-en" lang="en">{q.stemEn}</span>}</p>
      </div>
      <Options options={q.options} chosen={chosen} answer={q.answer} reveal={answered} disabled={answered} english={english} lang={lang} onPick={pick}/>
      
      {navNear && !phone && (<div className="cr-near-nav">
          <Button kind="quiet" onClick={prev} disabled={neighbour(-1) === null}>{w.prev}</Button>
          <Button kind={answered ? "primary" : "plain"} onClick={next}>{neighbour(1) === null && answered ? w.back : w.next}</Button>
        </div>)}
      <Feedback q={q} chosen={chosen} shown={answered} english={english} lang={lang}/>
    </>);
    const canMark = colour === "green" || colour === "amber";
    const mark = () => store.mark(q.id, colour === "green" ? "amber" : "green");
    const foot = (<>
      <Button kind="quiet" onClick={prev} disabled={neighbour(-1) === null} className="cr-prev" aria-label={w.prev}><Icon name="chevronLeft" size={20} className="mob-only"/><span className="desk-only">{w.prev}</span></Button>
      {colour !== "grey" && <Button size="sm" onClick={() => setResetOpen(true)} className="cr-reset desk-only">{w.reset}</Button>}
      <span className="cr-foot-mid">
        <span className="cr-saved" aria-live="polite">{saved ? <><Icon name="check" size={14} className="mob-only"/>{w.saved}</> : ""}</span>
        {canMark && (<button type="button" className="cr-mark desk-only" data-tone={colour} onClick={mark}>
            <Icon name="flag" size={14}/>{colour === "green" ? w.markAmber : w.markGreen}
          </button>)}
      </span>
      {canRetry && <Button onClick={retry} className="cr-retry desk-only">{w.retry}</Button>}
      <Button kind={answered ? "primary" : "plain"} onClick={next} className="cr-main" aria-label={neighbour(1) === null && answered ? w.back : w.next}>
        <span className="desk-only">{neighbour(1) === null && answered ? w.back : w.next}</span><Icon name="chevronRight" size={22} className="mob-only"/>
      </Button>
    </>);
    const touched = all.green + all.amber + all.red;
    const restartWord = series ? w.restartSeries : w.restart;
    const filterBtn = (<Button size="sm" kind="quiet" icon="filter" className="cr-filter desk-only" aria-haspopup="dialog" aria-pressed={!!filter} onClick={openFilter}>
      {w.filter}{filter && <span className="cr-filter-dots" aria-hidden="true">{TONES.filter((t) => filter.includes(t)).map((t) => <i key={t} className="cr-pick cr-pick-dot" data-tone={t}/>)}</span>}
    </Button>);
    const more = (<>
    {touched > 0 && !wrong && <Button size="sm" kind="quiet" icon="refresh" className="cr-restart desk-only" title={restartWord} aria-label={restartWord} onClick={() => setRestartOpen(true)}><span className="cr-wide">{restartWord}</span></Button>}
    {filterBtn}
    <Button size="sm" kind="quiet" icon="bolt" className="cr-quick desk-only" onClick={openQuick}>{w.quick}</Button>
    
    <Button size="sm" kind="quiet" icon={reported.has(q.id) ? "check" : "flag"} className="cr-report desk-only" title={reported.has(q.id) ? w.reported : w.report} aria-label={w.report} onClick={openReport}><span className="cr-wide">{w.report}</span></Button>
    <button type="button" className="cr-more-btn mob-only" aria-label={w.more} aria-haspopup="dialog" aria-expanded={moreOpen} onClick={() => setMoreOpen(true)}><Icon name="more" size={20}/></button>
    </>);
    const moreRows: MoreRow[] = [];
    if (section === "co")
        moreRows.push({ icon: "refresh", label: w.autoplay, on: () => setSwitch("autoplay", !autoplay), toggle: autoplay });
    if (canMark)
        moreRows.push({ icon: "flag", tone: colour === "green" ? "amber" : "ok", label: colour === "green" ? w.markAmber : w.markGreen, on: mark });
    if (canRetry)
        moreRows.push({ icon: "refresh", label: w.retry, on: retry });
    if (colour !== "grey")
        moreRows.push({ icon: "x", label: w.reset, on: () => setResetOpen(true) });
    moreRows.push({ icon: "alert", tone: "bad", label: reported.has(q.id) ? `${w.report} · ${w.reported}` : w.report, on: openReport });
    moreRows.unshift({ icon: "filter", label: filter ? `${w.filter} · ${filter.map((t) => w.legend[t]).join(", ")}` : w.filter, on: openFilter }, { icon: "bolt", label: w.quick, on: openQuick });
    if (touched > 0 && !wrong)
        moreRows.push({ icon: "refresh", tone: "bad", label: restartWord, on: () => setRestartOpen(true) });
    const grey = total - all.green - all.amber - all.red;
    const countOf = (t: Tone) => (t === "grey" ? grey : all[t]);
    const filterSheet = (<Sheet open={filterOpen} title={w.filterTitle} onClose={() => setFilterOpen(false)} actions={<><Button onClick={() => applyFilter([])}>{w.filterAll}</Button><Button kind="primary" disabled={!draft.some((t) => countOf(t) > 0)} onClick={() => applyFilter(draft)}>{w.filterApply}</Button></>}>
      <div className="cr-filter-rows" role="group" aria-label={w.filterTitle}>
        {TONES.map((t) => (<button key={t} type="button" className="cr-filter-row" role="checkbox" aria-checked={draft.includes(t)} disabled={!countOf(t)} onClick={() => setDraft((d) => (d.includes(t) ? d.filter((x) => x !== t) : [...d, t]))}>
            <i className="cr-filter-box" aria-hidden="true">{draft.includes(t) && <Icon name="check" size={14}/>}</i>
            <i className="cr-pick cr-pick-dot" data-tone={t} aria-hidden="true"/>
            <b>{w.legend[t]}</b>
            <span className="num">{countOf(t)}</span>
          </button>))}
      </div>
    </Sheet>);
    const shownN = list ? Math.max(1, at + 1) : n;
    const shownTotal = list ? list.length : total;
    if (quick === "on") {
        return (<QuickMode section={section} level={level} label={where} lang={lang} questions={qs!} list={list ?? qs!.map((_, i) => i)} state={store.state} onAnswer={store.answer} onBack={onExit} onStandard={() => setQuick("off")} onOpen={(i) => { setIdx(i); setQuick("off"); }} filterBtn={filterBtn} onFilter={openFilter} filtered={!!filter}>
        {filterSheet}
      </QuickMode>);
    }
    return (<Shell mode="practice" section={section} lang={lang} onBack={onExit} backLabel={w.back} title={title} progress={progress(shownN, shownTotal)} page={q?.id} english={english} code={<b><Icon name={section} size={16}/>{section.toUpperCase()}</b>} mid={wrong ? w.wrongShort : series ? w.seriesShort(series) : level} subline={total ? `${shownN} / ${shownTotal}` : undefined} more={more} strip={total ? <Strip current={n} total={total} tone={tone} fresh={fresh} onPick={(k) => go(k - 1)} only={only} lang={lang}/> : undefined} rail={<Rail ref={rail} current={n} total={total} tone={tone} fresh={fresh} onPick={(k) => go(k - 1)} only={only} lang={lang}/>} band={!online ? <><Icon name="wifiOff" size={16}/><span>{w.offlinePractice}</span></> : undefined} left={left} right={right} foot={foot}>
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} rows={moreRows} label={w.more}/>
      {filterSheet}
      <Picker open={picker} onClose={() => setPicker(false)} current={n} total={total} tone={tone} fresh={fresh} onPick={(k) => go(k - 1)} only={only} lang={lang} legend/>
      <Sheet open={resetOpen} title={w.resetTitle} onClose={() => setResetOpen(false)} actions={<><Button onClick={() => setResetOpen(false)}>{w.cancel}</Button><Button kind="danger" onClick={() => { store.reset(q.id); setLocal({ qid: q.id, chosen: null, retrying: false }); setResetOpen(false); }}>{w.reset}</Button></>}>
        <p>{w.resetBody}</p>
      </Sheet>
      <Sheet open={restartOpen} title={series ? w.restartSeriesTitle(series) : w.restartTitle(level)} onClose={() => setRestartOpen(false)} actions={<><Button onClick={() => setRestartOpen(false)}>{w.cancel}</Button><Button kind="danger" onClick={() => { store.resetLevel(); setLocal(null); setFilter(null); setList(null); setRestartOpen(false); }}>{restartWord}</Button></>}>
        <p>{series ? w.restartSeriesBody(series, touched) : w.restartBody(level, touched)}</p>
      </Sheet>
      <Sheet open={reportOpen} title={w.report} onClose={() => setReportOpen(false)} actions={<><Button onClick={() => setReportOpen(false)}>{w.cancel}</Button><Button kind="primary" icon="send" busy={sending} disabled={!message.trim()} onClick={sendReport}>{w.send}</Button></>}>
        <p className="muted">{wrong ? `${w[section]} · ${q.level}` : series ? `${w[section]} · ${w.seriesN(series)} · ${q.level}` : w.reportRef(w[section], level, n)}</p>
        <textarea className="note" value={message} onChange={(e) => setMessage(e.target.value)} rows={5} maxLength={2000} aria-label={w.reportMessage}/>
      </Sheet>
    </Shell>);
}
export type MoreRow = {
    icon: "flag" | "refresh" | "alert" | "x" | "chat" | "filter" | "bolt";
    tone?: string;
    label: string;
    on: () => void;
    off?: boolean;
    toggle?: boolean;
};
export function MoreSheet({ open, onClose, rows, label }: {
    open: boolean;
    onClose: () => void;
    rows: MoreRow[];
    label: string;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const d = ref.current;
        if (!d)
            return;
        if (open && !d.open)
            d.showModal();
        if (!open && d.open)
            d.close();
    }, [open]);
    return (<dialog ref={ref} className="sheet cr-more" onClose={onClose} onClick={(e) => { if (e.target === ref.current)
        onClose(); }} aria-label={label}>
      <div className="cr-more-body">
        <i className="cr-more-grip" aria-hidden="true"/>
        {rows.map((r) => (<button key={r.label} type="button" className="cr-more-row" data-tone={r.tone} disabled={r.off} role={r.toggle !== undefined ? "switch" : undefined} aria-checked={r.toggle} onClick={() => { if (r.toggle === undefined)
            onClose(); r.on(); }}>
            <span className="cr-more-icon"><Icon name={r.icon} size={18}/></span>
            <b>{r.label}</b>
            {r.toggle !== undefined
                ? <i className="cr-switch-track cr-more-track" aria-hidden="true"><i className="cr-switch-knob"/></i>
                : <Icon name="chevronRight" size={18} className="cr-more-chev"/>}
          </button>))}
      </div>
    </dialog>);
}
