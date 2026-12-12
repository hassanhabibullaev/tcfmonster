import { useEffect, useMemo, useState } from "react";
import { coExamMinutes } from "../../../../shared/co-pacing.ts";
import { BackLink, Button, Chip, Empty, Icon, Mark, Sheet } from "../../../ui/ui.tsx";
import { go, linkProps } from "../../../ui/router.ts";
import { longDate, type Lang } from "../../i18n.ts";
import { api } from "../../api.ts";
import { WORDS } from "./words.ts";
import { Nclc } from "./SectionPage.tsx";
import { armStart, countdown, dayOf, deleteAttempt, finishAttempt, isLive, isRunning, useAttempts, noteRunning, resultPath, sallePath, serverNow, toMs, useRunning, DURATION_MIN, EXAM_QUESTIONS, type AttemptMode, type AttemptRow, type CoceSection } from "./shared.ts";
export type ExamCardProps = {
    section: CoceSection;
    exam: number;
    lang: Lang;
    settings?: Record<string, unknown> | null;
    onSettings?: (patch: Record<string, unknown>) => void | Promise<void>;
};
export function ExamCard({ section, exam, lang }: ExamCardProps) {
    const w = WORDS[lang];
    const [tries, setTries] = useState(0);
    const all = useAttempts(section, tries).rows;
    const [deleted, setDeleted] = useState<Set<string>>(() => new Set());
    const rows = useMemo(() => (all ? all.filter((a) => a.section === section && a.exam === exam && !deleted.has(String(a.id))) : all), [all, section, exam, deleted]);
    const { attempt: running, loaded, set } = useRunning();
    const [mode, setMode] = useState<AttemptMode>("training");
    const [del, setDel] = useState<AttemptRow | null>(null);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const sorted = useMemo(() => [...(rows ?? [])].sort((a, b) => toMs(b.startedAt) - toMs(a.startedAt)), [rows]);
    const finished = sorted.filter((a) => !isLive(a, running, loaded));
    const here = !!running && running.section === section && running.exam === exam;
    async function remove() {
        if (!del)
            return;
        setBusy(true);
        setFailed(false);
        try {
            await deleteAttempt(del.id);
            setDeleted((d) => new Set(d).add(String(del.id)));
            setDel(null);
        }
        catch {
            setFailed(true);
        }
        finally {
            setBusy(false);
        }
    }
    return (<div className="section-page cp-page">
      <div className="cp-back-row"><BackLink to={`/${section}/exam`} label={w.allExams}/><span className="cp-back-where mob-only">{w.examsOf(section)}</span></div>

      <section className="card cp-hero" aria-labelledby="cp-hero-title">
        <header className="cp-hero-head">
          <Mark s={section} big iconOnly/>
          <b className="cp-hero-no mob-only num" aria-hidden="true">{exam}</b>
          <div className="cp-hero-text">
            <h1 id="cp-hero-title" className="display"><span className="desk-only">{w.examTitle(section, exam)}</span><span className="mob-only">{w.examShort(section)}</span></h1>
            <p className="cp-meta">
              <span>{w.questions(EXAM_QUESTIONS)} · {w.minutes(section === "co" ? coExamMinutes(exam) : DURATION_MIN[section])}</span>
              {rows === undefined ? <span className="skeleton cp-skel-chip"/> : (<Chip tone={here ? "amber" : finished.length ? "ok" : "new"} dot={here}>{here ? w.running : finished.length ? w.done : w.newExam}</Chip>)}
            </p>
          </div>
        </header>

        {running ? (<>
            <Running attempt={running} lang={lang} onGone={() => set(null)}/>
            
            <Button kind="quiet" icon="spark" className="cp-hero-free" onClick={() => { armStart(section, exam); go(`/${section}/exam/${exam}/free`); }}>{w.modeTraining}</Button>
          </>) : (<>
            
            <div className="picks cp-picks" role="group" aria-label={w.modeChoice}>
              {(["training", "exam"] as const).map((m) => (<button key={m} type="button" className="pick cp-mode" data-mode={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
                  <span className="cp-mode-head">
                    <Icon name={m === "exam" ? "clock" : "spark"} size={18} className="cp-mode-icon"/>
                    <b><span className="desk-only">{m === "exam" ? w.modeExam : w.modeTraining}</span><span className="mob-only">{m === "exam" ? w.modeExamShort : w.modeTrainingShort}</span></b>
                  </span>
                  <span className="cp-mode-sum desk-only">{w.modeSummary[m]}</span>
                  <ModeRows minutes={section === "co" ? coExamMinutes(exam) : undefined} m={m} section={section} lang={lang} className="desk-only"/>
                </button>))}
            </div>
            <div className="cp-mode-mob mob-only" data-mode={mode}>
              <p className="cp-mode-sum">{w.modeSummary[mode]}</p>
              <ModeRows minutes={section === "co" ? coExamMinutes(exam) : undefined} m={mode} section={section} lang={lang}/>
            </div>
            {mode === "exam" && <p className="cp-hero-line"><Icon name="info" size={14}/>{w.lineClock}</p>}
            <Button kind="primary" className="cp-hero-start" disabled={!loaded} onClick={() => {
                armStart(section, exam);
                go(mode === "training" ? `/${section}/exam/${exam}/free` : sallePath({ section, exam, mode }));
            }}>{w.start}</Button>
          </>)}
      </section>

      {rows === undefined ? (<div className="cp-attempts" aria-busy="true">{[0, 1].map((i) => <div key={i} className="skeleton cp-skel-row"/>)}</div>) : rows === null ? (<Empty icon={section} title={w.failed}><Button size="sm" icon="refresh" onClick={() => setTries((n) => n + 1)}>{w.retry}</Button></Empty>) : sorted.length > 0 && (<section className="cp-past">
          <h2>{w.pastAttempts}</h2>
          <ul className="cp-attempts">
            {sorted.map((a) => (<li key={a.id} className="card cp-attempt">
                <span className="cp-attempt-date">{longDate(dayOf(a.startedAt), lang)}</span>
                <span className="cp-attempt-mode"><Chip tone={a.mode === "training" ? "sun" : "muted"}>{w.modeShort[a.mode === "training" ? "training" : "exam"]}</Chip></span>
                {isLive(a, running, loaded) ? (<>
                    <span className="cp-attempt-score"><Chip tone="amber" dot>{w.running}</Chip></span>
                    <span />
                    <Button size="sm" className="cp-attempt-open" onClick={() => go(sallePath(a))}>{w.resume}</Button>
                    <span className="cp-attempt-del"/>
                  </>) : isRunning(a) ? (<>
                    <span className="cp-attempt-score"><Chip tone="amber">{w.timedOut}</Chip></span>
                    <span />
                    <span />
                    <span className="cp-attempt-del"/>
                  </>) : (<>
                    <span className="cp-attempt-score num">{a.score ?? "—"}<span className="muted small"> / 699</span></span>
                    <span className="cp-attempt-nclc"><Nclc n={a.nclc} lang={lang}/>{a.ended && a.ended !== "done" && <Chip tone={a.ended === "abandon" ? "bad" : "amber"}>{a.ended === "abandon" ? w.abandoned : w.timedOut}</Chip>}</span>
                    <a className="btn sm cp-attempt-open" aria-label={w.review} {...linkProps(resultPath(a))}><span className="desk-only">{w.review}</span><Icon name="eye" size={16} className="mob-only"/></a>
                    <button type="button" className="hist-del cp-attempt-del" aria-label={w.deleteAttempt} title={w.deleteAttempt} onClick={() => { setFailed(false); setDel(a); }}><Icon name="x" size={16}/></button>
                  </>)}
              </li>))}
          </ul>
        </section>)}

      <Sheet open={del !== null} title={w.deleteTitle} onClose={() => !busy && setDel(null)} actions={<>
        <Button onClick={() => setDel(null)} disabled={busy}>{w.cancel}</Button>
        <Button kind="danger" busy={busy} onClick={remove}>{w.deleteAttempt}</Button>
      </>}>
        <p>{w.deleteBody}</p>
        {failed && <p className="bad-text">{w.failed}</p>}
      </Sheet>
    </div>);
}
function Running({ attempt, lang, onGone }: {
    attempt: AttemptRow;
    lang: Lang;
    onGone: () => void;
}) {
    const w = WORDS[lang];
    const [now, setNow] = useState(serverNow);
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        setNow(serverNow());
        const id = setInterval(() => setNow(serverNow()), 1000);
        return () => clearInterval(id);
    }, [attempt.id]);
    const left = toMs(attempt.deadlineAt) - now;
    async function abandon() {
        setBusy(true);
        setFailed(false);
        try {
            const done = await finishAttempt(attempt.id, "abandon");
            setOpen(false);
            onGone();
            noteRunning(null);
            go(resultPath(done ?? attempt));
        }
        catch {
            setFailed(true);
        }
        finally {
            setBusy(false);
        }
    }
    return (<div className="cp-hero-running" role="status">
      <p className="cp-hero-running-text">
        <strong>{w.bandText(attempt.section, attempt.exam)}</strong>
        <span className="num">{isNaN(left) ? "" : countdown(left)}</span>
      </p>
      <div className="cp-hero-actions">
        <Button kind="primary" onClick={() => go(sallePath(attempt))}>{w.resume}</Button>
        <Button kind="quiet" onClick={() => setOpen(true)}>{w.abandon}</Button>
      </div>
      <Sheet open={open} title={w.abandonTitle} onClose={() => !busy && setOpen(false)} actions={<>
        <Button onClick={() => setOpen(false)} disabled={busy}>{w.keepGoing}</Button>
        <Button kind="danger" busy={busy} onClick={abandon}>{w.abandon}</Button>
      </>}>
        <p>{w.abandonBody}</p>
        {failed && <p className="bad-text">{w.failed}</p>}
      </Sheet>
    </div>);
}
const ROW_ICONS = ["clock", "play", "eye", "check", "arrowRight", "trendUp"] as const;
function ModeRows({ m, section, lang, className, minutes }: {
    m: AttemptMode;
    section: CoceSection;
    lang: Lang;
    className?: string;
    minutes?: number;
}) {
    const w = WORDS[lang];
    return (<span className={`cp-mode-rows${className ? ` ${className}` : ""}`} role="list">
      {w.modeLines[m][section].map((l, i) => (<span key={l} className="cp-mode-row" role="listitem">
          <Icon name={section === "ce" && i === 1 ? "pencil" : ROW_ICONS[i]} size={15}/>
          <span>{i === 0 && m === "exam" && minutes ? l.replace(/^\d+ minutes/, `${minutes} minutes`) : l}</span>
        </span>))}
    </span>);
}
