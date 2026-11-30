import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Icon, Sheet } from "../../../ui/ui.tsx";
import type { Lang } from "../../i18n.ts";
import type { Key, Question, Section } from "../bank.ts";
import { DURATION_MIN, EXAM_QUESTIONS, placementOf, type Attempt } from "./attempt.ts";
import { Shell, type Progress } from "./Shell.tsx";
import { Player, type PlayerHandle } from "./Player.tsx";
import { Caution, Fold, Hint, MiniSeg, Panel, PanelBar, Passage } from "./Passage.tsx";
import { Transcript } from "./Transcript.tsx";
import { Switch } from "./Shell.tsx";
import { MoreSheet, type Help, type MoreRow } from "./PracticeRoom.tsx";
import { Options } from "./Options.tsx";
import { Feedback } from "./Feedback.tsx";
import { ReportButton } from "./Report.tsx";
import { playAnswerTone } from "./sound.ts";
import { Picker, type PickTone } from "./Picker.tsx";
import { Rail, type RailHandle } from "./Rail.tsx";
import { call, serverNow, useKeys, useOnline, usePhone } from "./hooks.ts";
import { keep } from "../../api-cache.ts";
import { useRoomWords } from "./words.ts";
import { coExamMinutes, pauseAfter, recordingS } from "./pacing.ts";
import type { MockHooks } from "../../mock/shell.tsx";
export type ExamRoomProps = {
    fresh?: boolean;
    section: Section;
    exam: number;
    attempt: Attempt;
    questions: Question[];
    lang: Lang;
    onFinished: (attempt: Attempt) => void;
    onLeave: () => void;
    mock?: MockHooks;
    help?: Help | null;
    onHelp?: (help: Help) => void;
};
const RETRY_MS = 10000;
const SEND_AFTER_MS = 20000;
const RESUME_PAUSE_S = 6;
type Phase = "run" | "frozen" | "finishing" | "failed";
function readCopy(key: string): {
    answers: Record<string, string>;
    unsent: string[];
} {
    try {
        const v = JSON.parse(localStorage.getItem(key) ?? "null");
        if (!v || typeof v !== "object" || Array.isArray(v))
            return { answers: {}, unsent: [] };
        if (v.v === 2 && v.answers && typeof v.answers === "object")
            return { answers: v.answers, unsent: Array.isArray(v.unsent) ? v.unsent.filter((k: unknown) => typeof k === "string") : [] };
        return { answers: v, unsent: Object.keys(v) };
    }
    catch {
        return { answers: {}, unsent: [] };
    }
}
export function ExamRoom({ section, exam, attempt, questions, lang, onFinished, onLeave, mock, fresh, help: helpIn, onHelp }: ExamRoomProps) {
    const w = useRoomWords(lang);
    const online = useOnline();
    const phone = usePhone();
    const total = questions.length;
    const mockStage = mock ? mock.stage as "co" | "ce" : null;
    const localKey = `tcfm-exam-${attempt.id}`;
    const posKey = `tcfm-exam-pos-${attempt.id}`;
    const firstCopy = useRef<{
        answers: Record<string, string>;
        unsent: string[];
    } | null>(null);
    if (!firstCopy.current)
        firstCopy.current = mock ? { answers: {}, unsent: [] } : readCopy(localKey);
    const unsent = useRef(new Set(firstCopy.current.unsent));
    const [answers, setAnswers] = useState<Record<string, string>>(() => {
        if (mock && mockStage)
            return { ...mock.store.answers(mockStage) };
        const kept = firstCopy.current!;
        const mine = Object.fromEntries([...unsent.current].filter((k) => kept.answers[k]).map((k) => [k, kept.answers[k]]));
        return { ...kept.answers, ...(attempt.answers ?? {}), ...mine };
    });
    const strictCo = section === "co" && attempt.mode !== "training";
    const keptPos = useRef<{
        i: number;
        played: string | null;
    } | null>(null);
    if (keptPos.current === null) {
        let v: {
            i?: unknown;
            played?: unknown;
        } | null = null;
        if (!mock)
            try {
                v = JSON.parse(localStorage.getItem(posKey) ?? "null");
            }
            catch { }
        keptPos.current = { i: typeof v?.i === "number" ? v.i : -1, played: typeof v?.played === "string" ? v.played : null };
    }
    const [idx, setIdx] = useState(() => {
        const i = questions.findIndex((q) => !answers[placementOf(q)]);
        const first = i < 0 ? Math.max(0, total - 1) : i;
        const kept = mock && mockStage ? mock.store.state.cursor[mockStage] : keptPos.current!.i;
        let last = -1;
        questions.forEach((q, k) => { if (answers[placementOf(q)])
            last = k; });
        if (strictCo)
            return Math.min(total - 1, Math.max(kept != null && kept >= 0 ? kept : 0, last >= 0 && i >= 0 && i < last ? last : first));
        if (kept != null && kept >= 0 && kept < total)
            return kept;
        return first;
    });
    const heardBefore = useRef<string | null | undefined>(undefined);
    if (heardBefore.current === undefined) {
        const q0 = questions[idx];
        heardBefore.current = mock && mockStage ? mock.store.state.heard[mockStage] ?? null
            : strictCo && q0 && (keptPos.current!.played === q0.id || !!answers[placementOf(q0)]) ? q0.id : "";
    }
    const [phase, setPhase] = useState<Phase>("run");
    const [left, setLeft] = useState(() => (mock ? (mock.endsAt == null ? DURATION_MIN[section] * 60 : (mock.endsAt - serverNow()) / 1000) : (Date.parse(attempt.deadlineAt) - serverNow()) / 1000));
    const [picker, setPicker] = useState(false);
    const [help, setHelp] = useState<Help>(() => helpIn ?? {});
    const [moreOpen, setMoreOpen] = useState(false);
    const reportOpen = useRef<(() => void) | null>(null);
    const [sheet, setSheet] = useState<"finish" | "leave" | null>(null);
    const [grace, setGrace] = useState<number | null>(null);
    const [heardId, setHeardId] = useState<string | null>(heardBefore.current ?? null);
    const [netDown, setNetDown] = useState(false);
    const player = useRef<PlayerHandle | null>(null);
    const rail = useRef<RailHandle>(null);
    const answersRef = useRef(answers);
    answersRef.current = answers;
    const dirty = useRef(false);
    const patchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const phaseRef = useRef(phase);
    phaseRef.current = phase;
    const pending = !!mock && mock.endsAt == null;
    const deadline = mock ? (mock.endsAt ?? Date.now() + DURATION_MIN[section] * 60000) : Date.parse(attempt.deadlineAt);
    const q = questions[idx];
    const n = idx + 1;
    const co = section === "co";
    const training = attempt.mode === "training";
    const strictOrder = co && !training;
    const strict = co && !training;
    const heard = !strict || heardId === q?.id;
    const check = useCallback(() => {
        if (mock)
            return;
        call<{
            attempt?: Attempt;
        }>(`/attempts/${attempt.id}`).then(({ status, data }) => {
            if (status !== 200 || !data.attempt?.answers || !alive.current || phaseRef.current === "finishing")
                return;
            if (data.attempt.ended) {
                forget();
                onFinished(data.attempt);
                return;
            }
            const server = data.attempt.answers;
            setAnswers((a) => {
                const mine = Object.fromEntries([...unsent.current].filter((k) => a[k]).map((k) => [k, a[k]]));
                return { ...a, ...server, ...mine };
            });
            for (const k of [...unsent.current])
                if (server[k] === answersRef.current[k])
                    unsent.current.delete(k);
            if (unsent.current.size)
                schedulePatch();
        }).catch(() => { });
    }, [attempt.id, mock]);
    useEffect(() => { if (!fresh)
        check(); }, [check]);
    useEffect(() => {
        if (mock)
            return;
        const onVis = () => { if (document.visibilityState === "visible")
            check(); };
        document.addEventListener("visibilitychange", onVis);
        return () => document.removeEventListener("visibilitychange", onVis);
    }, [check, mock]);
    const saveCopy = useCallback(() => {
        if (mock)
            return;
        try {
            if (Object.keys(answersRef.current).length)
                localStorage.setItem(localKey, JSON.stringify({ v: 2, answers: answersRef.current, unsent: [...unsent.current] }));
        }
        catch { }
    }, [localKey, mock]);
    useEffect(() => { saveCopy(); }, [answers, saveCopy]);
    const forget = useCallback(() => { if (mock)
        return; try {
        localStorage.removeItem(localKey);
        localStorage.removeItem(posKey);
    }
    catch { } }, [localKey, posKey, mock]);
    const played = useRef<string | null>(keptPos.current?.played ?? null);
    const savePos = useCallback((i: number) => { if (mock)
        return; try {
        localStorage.setItem(posKey, JSON.stringify({ i, played: played.current }));
    }
    catch { } }, [posKey, mock]);
    useEffect(() => { savePos(idx); }, [idx, savePos]);
    useEffect(() => { if (!mock)
        return; setNetDown(mock.store.isNetDown); return mock.store.subscribe(setNetDown); }, [mock]);
    useEffect(() => { if (mock && mockStage)
        mock.store.setCursor(mockStage, idx); }, [mock, mockStage, idx]);
    useEffect(() => { if (strict && q && heardBefore.current === q.id)
        setGrace(Date.now() + RESUME_PAUSE_S * 1000); }, [q]);
    useEffect(() => {
        if (pending) {
            setLeft((section === "co" ? coExamMinutes(exam) : DURATION_MIN[section]) * 60);
            return;
        }
        const id = setInterval(() => setLeft((deadline - serverNow()) / 1000), 250);
        return () => clearInterval(id);
    }, [deadline, pending, section]);
    useEffect(() => { mock?.onReady(); }, [mock]);
    const alive = useRef(true);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    const unsentAnswers = () => Object.fromEntries([...unsent.current].filter((k) => answersRef.current[k]).map((k) => [k, answersRef.current[k]]));
    const sendPatch = useCallback(async (keepalive = false) => {
        if (mock) {
            await mock.store.send(keepalive);
            return;
        }
        if (patchTimer.current) {
            clearTimeout(patchTimer.current);
            patchTimer.current = null;
        }
        if (!dirty.current)
            return;
        dirty.current = false;
        const sent = unsentAnswers();
        try {
            const { status, data } = await call<{
                attempt?: Attempt;
            }>(`/attempts/${attempt.id}`, { method: "PATCH", keepalive, json: { answers: sent, at: new Date(serverNow()).toISOString() } });
            if (status >= 500 || status === 0 || status === 401)
                throw new Error(String(status));
            if (status === 409 && data.attempt?.ended) {
                if (alive.current && phaseRef.current === "run") {
                    forget();
                    onFinished(data.attempt);
                }
                return;
            }
            for (const [k, v] of Object.entries(sent))
                if (answersRef.current[k] === v)
                    unsent.current.delete(k);
            saveCopy();
            setNetDown(false);
        }
        catch {
            dirty.current = true;
            setNetDown(true);
            patchTimer.current = setTimeout(() => void sendPatch(), RETRY_MS);
        }
    }, [attempt.id, mock, forget, onFinished, saveCopy]);
    const schedulePatch = useCallback(() => {
        if (mock)
            return;
        dirty.current = true;
        if (patchTimer.current)
            clearTimeout(patchTimer.current);
        patchTimer.current = setTimeout(() => void sendPatch(), SEND_AFTER_MS);
    }, [sendPatch, mock]);
    useEffect(() => {
        const hide = () => { if (document.visibilityState === "hidden")
            void sendPatch(true); };
        const unload = (e: BeforeUnloadEvent) => { if (phaseRef.current === "run")
            e.preventDefault(); };
        const gone = () => void sendPatch(true);
        const back = () => void sendPatch();
        document.addEventListener("visibilitychange", hide);
        window.addEventListener("pagehide", gone);
        window.addEventListener("beforeunload", unload);
        window.addEventListener("online", back);
        return () => {
            document.removeEventListener("visibilitychange", hide);
            window.removeEventListener("pagehide", gone);
            window.removeEventListener("beforeunload", unload);
            window.removeEventListener("online", back);
            void sendPatch(true);
        };
    }, [sendPatch]);
    const setAnswer = useCallback((key: Key | "-") => {
        if (!q || phase !== "run" || pending)
            return;
        if (training && /^[ABCD]$/.test(answersRef.current[placementOf(q)] ?? ""))
            return;
        if (training && key !== "-")
            playAnswerTone(key === q.answer);
        unsent.current.add(placementOf(q));
        setAnswers((a) => ({ ...a, [placementOf(q)]: key }));
        if (mock && mockStage)
            mock.store.setAnswer(mockStage, placementOf(q), key);
        schedulePatch();
    }, [q, phase, schedulePatch, mock, mockStage, pending, training]);
    const go = useCallback((i: number) => { if (i >= 0 && i < total) {
        setGrace(null);
        setIdx(i);
    } }, [total]);
    const next = useCallback(() => { if (!heard)
        return; if (idx >= total - 1)
        setSheet("finish");
    else
        go(idx + 1); }, [heard, idx, total, go]);
    useEffect(() => {
        if (grace === null)
            return;
        const id = setTimeout(() => { setGrace(null); if (phaseRef.current === "run")
            next(); }, Math.max(0, grace - Date.now()));
        return () => clearTimeout(id);
    }, [grace, next]);
    const onAudioError = useCallback(() => {
        if (!q || !strict)
            return;
        if (!answersRef.current[placementOf(q)])
            setAnswer("-");
        setHeardId(q.id);
        setGrace(Date.now() + 1200);
    }, [q, setAnswer, strict]);
    const onPlayed = useCallback(() => {
        if (!q || !strict)
            return;
        played.current = q.id;
        savePos(idx);
        if (mock && mockStage)
            mock.store.setHeard(mockStage, q.id);
    }, [q, strict, savePos, idx, mock, mockStage]);
    const onRecordingEnded = useCallback(() => {
        if (!q)
            return;
        const d = player.current?.audio?.duration;
        const heardS = Number.isFinite(d) && (d as number) > 0 ? (d as number) : recordingS(q.placement, idx + 1);
        const coming = questions.slice(idx + 1).map((x, k) => recordingS(x.placement, idx + 2 + k));
        const allowed = pauseAfter((deadline - serverNow()) / 1000, heardS, coming, (mock ? DURATION_MIN.co : coExamMinutes(exam)) * 60, EXAM_QUESTIONS);
        setHeardId(q.id);
        if (mock && mockStage)
            mock.store.setHeard(mockStage, q.id);
        setGrace(Date.now() + Math.round(allowed * 1000));
    }, [q, idx, questions, deadline, mock, mockStage]);
    const lastEnded = useRef<"done" | "abandon">("done");
    const finish = useCallback(async (ended: "done" | "abandon") => {
        lastEnded.current = ended;
        setSheet(null);
        setPhase("finishing");
        if (mock) {
            for (let i = 0; i < 5; i++) {
                await sendPatch();
                if (!mock.store.unsent)
                    break;
                await new Promise((r) => setTimeout(r, 2000));
            }
            mock.onStageEnd(ended);
            return;
        }
        if (patchTimer.current) {
            clearTimeout(patchTimer.current);
            patchTimer.current = null;
        }
        const answers = unsent.current.size ? unsentAnswers() : undefined;
        dirty.current = false;
        try {
            const { status, data } = await call<{
                attempt?: Attempt;
            }>(`/attempts/${attempt.id}/finish`, { json: { ended, answers, at: new Date(serverNow()).toISOString() } });
            if (status < 300 && data.attempt) {
                forget();
                keep(`/attempts/${attempt.id}`, { attempt: data.attempt });
                onFinished(data.attempt);
                return;
            }
            if (status === 409 || status === 404) {
                const r = await call<{
                    attempt?: Attempt;
                }>(`/attempts/${attempt.id}`);
                if (r.data.attempt?.ended) {
                    forget();
                    onFinished(r.data.attempt);
                    return;
                }
            }
            if (answers)
                dirty.current = true;
            setPhase("failed");
        }
        catch {
            if (answers)
                dirty.current = true;
            setPhase("failed");
        }
    }, [attempt.id, onFinished, sendPatch, forget, mock]);
    useEffect(() => {
        if (phase !== "run" || left > 0)
            return;
        setSheet(null);
        setPhase("frozen");
        player.current?.pause();
    }, [left, phase]);
    useEffect(() => {
        if (phase !== "frozen")
            return;
        const id = setTimeout(() => void finish("done"), 1000);
        return () => clearTimeout(id);
    }, [phase, finish]);
    const leave = async () => { setSheet(null); await sendPatch(true); onLeave(); };
    const armed = useRef(false);
    useEffect(() => {
        const arm = () => { history.pushState({ examGuard: true }, "", location.href); armed.current = true; };
        arm();
        const onPop = () => {
            if (!armed.current)
                return;
            armed.current = false;
            if (phaseRef.current === "run") {
                arm();
                setSheet("leave");
            }
        };
        window.addEventListener("popstate", onPop);
        return () => { window.removeEventListener("popstate", onPop); armed.current = false; };
    }, []);
    useKeys(phase === "run" && !!q, {
        digit: (d) => { const o = q?.options[d - 1]; if (o)
            setAnswer(o.key); },
        enter: next,
        esc: () => setSheet("leave"),
        space: co ? (strict ? () => player.current?.play() : () => player.current?.toggle()) : undefined,
        left: strictOrder ? undefined : () => go(idx - 1),
        right: strictOrder ? undefined : () => go(idx + 1),
    });
    const unanswered = useMemo(() => questions.map((x, i) => (answers[placementOf(x)] ? null : i + 1)).filter((v): v is number => v !== null), [questions, answers]);
    const tone = useCallback((k: number): PickTone => {
        const x = questions[k - 1], a = answers[placementOf(x)];
        if (!a)
            return "todo";
        if (!training || a === "-")
            return "done";
        return a === x.answer ? "green" : "red";
    }, [answers, questions, training]);
    const title = useMemo(() => <span className="cr-title-text">{w[section]}{training ? ` · ${w.training}` : ""}</span>, [section, training, w]);
    const done = total - unanswered.length;
    if (!q)
        return null;
    const given = answers[placementOf(q)];
    const chosen: Key | null = given === "A" || given === "B" || given === "C" || given === "D" ? given : null;
    const band = !online || netDown ? <><Icon name="wifiOff" size={16}/><span>{w.offlineExam}</span></>
        : phase === "failed" ? <><span>{w.finishFailed}</span><Button size="sm" icon="refresh" onClick={() => void finish(lastEnded.current)}>{w.retry}</Button></> : undefined;
    const h = (co ? help.co : help.ce) ?? {};
    const english = training && !!h.english, showHint = training && !!h.hint, showTranscript = training && co && !!help.co?.transcript;
    const autoplay = training && co && !!help.co?.autoplay;
    const setSwitch = (key: "transcript" | "hint" | "english" | "autoplay", v: boolean) => {
        const nextHelp: Help = { ...help, [section]: { ...(co ? help.co : help.ce), [key]: v } };
        setHelp(nextHelp);
        onHelp?.(nextHelp);
    };
    const langSeg = <MiniSeg value={english ? "en" : "fr"} options={[["fr", "FR"], ["en", "EN"]]} onChange={(v) => setSwitch("english", v === "en")} label={w.english}/>;
    const transcriptEl = <Transcript text={q.transcript} textEn={q.transcriptEn} words={q.words} segments={q.segments} english={english} lang={lang} player={player} optionsEn={q.options.map((o) => o.textEn)}/>;
    const leftCol = training && co ? (<>
      {phone && <PanelBar><span className="spacer"/>{langSeg}</PanelBar>}
      <Player ref={player} src={q.audio ?? ""} resetKey={`${attempt.id}/${q.id}`} maxPlays={null} scrubber autoplay={autoplay} lang={lang} onError={onAudioError}/>
      <Caution caution={q.caution} lang={lang}/>
      {phone ? (<>
          {q.image && <img className="cr-picture cr-picture-top" src={q.image} alt=""/>}
          <div className="cr-text cr-folds">
            <Fold title={w.transcript} open={showTranscript} onToggle={(v) => setSwitch("transcript", v)} disabled={!q.transcript}>{transcriptEl}</Fold>
            <Fold title={w.hint} open={showHint} onToggle={(v) => setSwitch("hint", v)} disabled={!q.hint}><Hint hint={q.hint} english={english} lang={lang}/></Fold>
          </div>
        </>) : (<>
          <PanelBar>
            <Switch label={w.autoplay} on={autoplay} onChange={(v) => setSwitch("autoplay", v)}/>
            <Switch label={w.transcript} on={showTranscript} onChange={(v) => setSwitch("transcript", v)}/>
            <Switch label={w.shortHint} on={showHint} disabled={!q.hint} onChange={(v) => setSwitch("hint", v)}/>
            {langSeg}
          </PanelBar>
          <div className="cr-text">
            {q.image && <img className="cr-picture" src={q.image} alt=""/>}
            {showTranscript && transcriptEl}
            {showHint && <Hint hint={q.hint} english={english} lang={lang}/>}
          </div>
        </>)}
    </>) : training ? (<Panel text={q.passage} textEn={q.passageEn} hint={q.hint} showHint={showHint} english={english} onShowHint={(v) => setSwitch("hint", v)} onEnglish={(v) => setSwitch("english", v)} highlight={null} highlightEn={null} lang={lang}/>) : co ? (<>
      <Player ref={player} src={q.audio ?? ""} resetKey={`${attempt.id}/${q.id}/${pending ? "wait" : "live"}`} maxPlays={strict ? (heardBefore.current === q.id ? 0 : 1) : null} scrubber={!strict} autoplay={!pending && !(strict && heardBefore.current === q.id)} locked={strict} lang={lang} onEnded={strict ? onRecordingEnded : undefined} onError={onAudioError} onPlays={strict ? onPlayed : undefined}/>
      <Caution caution={q.caution} lang={lang}/>
      {strict && <div className="cr-grace" aria-hidden="true">{grace !== null && <i key={grace} style={{ animationDuration: `${Math.max(0, grace - Date.now())}ms` }}/>}</div>}
      <div className="cr-text">{q.image && <img className="cr-picture" src={q.image} alt=""/>}</div>
    </>) : (<div className="cr-text"><Passage text={q.passage} textEn={null} english={false}/></div>);
    const right = (<>
      <div className="cr-stem"><p><span lang="fr">{q.stem}</span>{english && q.stemEn && <span className="cr-en" lang="en">{q.stemEn}</span>}</p></div>
      
      <Options options={q.options} chosen={chosen} answer={q.answer} reveal={training && !!chosen} disabled={phase !== "run" || (strict && given === "-") || (training && !!chosen)} english={english} lang={lang} onPick={setAnswer}/>
      {training && <Feedback q={q} chosen={chosen} shown={!!chosen} english={english} lang={lang}/>}

    </>);
    const progress: Progress = { n, total, parts: { done }, onOpen: () => (phone ? setPicker(true) : rail.current?.focus()), label: `${w.questionOf(n, total)} · ${w.done} ${done} · ${w.todo} ${total - done}`, popup: phone };
    const last = idx === total - 1;
    const foot = (<>
      <Button kind="quiet" onClick={() => setSheet("finish")} disabled={phase !== "run" || (strict && !(last && heard)) || pending} busy={phase === "finishing"} className="room-finish" aria-label={w.finish}><Icon name="stop" size={18} className="mob-only icon-fill"/><span className="desk-only">{w.finish}</span></Button>
      <span className="cr-foot-mid"/>
      {!strictOrder && <Button kind="quiet" onClick={() => go(idx - 1)} disabled={idx === 0} className="cr-prev" aria-label={w.prev}><Icon name="chevronLeft" size={20} className="mob-only"/><span className="desk-only">{w.prev}</span></Button>}
      <Button className="cr-grid mob-only num" aria-haspopup="dialog" onClick={() => setPicker(true)} aria-label={progress.label}><Icon name="grid" size={16}/>{n} / {total}</Button>
      {training && last
            ? <Button kind="primary" onClick={() => setSheet("finish")} className="cr-main" disabled={phase !== "run"} busy={phase === "finishing"}>{w.finishFree}<Icon name="check" size={20} className="mob-only"/></Button>
            : <Button kind="primary" onClick={next} className="cr-main" disabled={phase !== "run" || !heard || last || pending}>{w.next}<Icon name="chevronRight" size={20} className="mob-only"/></Button>}
    </>);
    const more = training && !mock ? (<>
      <ReportButton q={q} lang={lang} className="cr-report desk-only" opener={reportOpen}/>
      <button type="button" className="cr-more-btn mob-only" aria-label={w.more} aria-haspopup="dialog" aria-expanded={moreOpen} onClick={() => setMoreOpen(true)}><Icon name="more" size={20}/></button>
    </>) : undefined;
    const moreRows: MoreRow[] = [];
    if (co)
        moreRows.push({ icon: "refresh", label: w.autoplay, on: () => setSwitch("autoplay", !autoplay), toggle: autoplay });
    moreRows.push({ icon: "alert", tone: "bad", label: w.report, on: () => reportOpen.current?.() });
    const whole = unanswered.length === 0;
    return (<div data-frozen={phase === "frozen" || undefined} className="cr-exam-wrap">
      <Shell mode="exam" section={section} title={title} sub={mock?.sub} lang={lang} page={q?.id} more={more} free={training} code={<b><Icon name={section} size={16}/>{section.toUpperCase()}</b>} mid={w.examNo(exam)} progress={progress} rail={<Rail ref={rail} current={n} total={total} tone={tone} onPick={strictOrder ? undefined : (k) => go(k - 1)} lang={lang}/>} clock={training ? null : { secondsLeft: left, idle: pending, label: left > 0 ? w.timeLeft : w.timeUp }} band={band} left={leftCol} right={right} foot={foot}>
        {more && <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} rows={moreRows} label={w.more}/>}
        <Picker open={picker} onClose={() => setPicker(false)} current={n} total={total} tone={tone} onPick={strictOrder ? undefined : (k) => go(k - 1)} lang={lang}/>
        
        <Sheet open={sheet === "finish"} title={w.finishTitle} onClose={() => setSheet(null)} className="cr-finish" actions={training
            ? <><Button onClick={() => setSheet(null)}>{w.keepGoing}</Button><Button kind="primary" onClick={() => void finish("done")}>{w.finishFree}</Button></>
            : <><Button onClick={() => setSheet(null)}>{w.continueExam}</Button>{whole ? <Button kind="primary" onClick={() => void finish("done")}>{w.finish}</Button> : <Button kind="danger" onClick={() => void finish("abandon")}>{w.abandonTest}</Button>}</>}>
          <ul className="cr-cells" aria-label={progress.label}>
            {questions.map((x, i) => <li key={x.id} className="cr-disc" data-tone={tone(i + 1)} aria-current={i === idx ? "true" : undefined}>{i + 1}</li>)}
          </ul>
          <p>{training ? (whole ? w.finishFreeAll : w.finishFreeBlank(unanswered.length)) : whole ? w.finishAll : <>{w.unanswered(unanswered.length)} {w.unansweredWrong}</>}</p>
        </Sheet>
        <Sheet open={sheet === "leave"} title={training ? w.leaveFreeTitle : w.leaveTitle} onClose={() => setSheet(null)} actions={<><Button onClick={() => setSheet(null)}>{w.stay}</Button><Button kind="primary" onClick={() => void leave()}>{w.leave}</Button></>}>
          <p>{training ? w.leaveFreeBody : w.leaveBody}</p>
        </Sheet>
      </Shell>
    </div>);
}
