import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BackLink, Button, Icon } from "../../../ui/ui.tsx";
import type { Lang } from "../../i18n.ts";
import type { Level, State } from "../../../../shared/progress.ts";
import type { Key, Question, Section } from "../bank.ts";
import { RoomBar } from "../../room-bar.tsx";
import { Player, type PlayerHandle } from "./Player.tsx";
import { Transcript } from "./Transcript.tsx";
import { Caution, Hint, Passage } from "./Passage.tsx";
import { Options } from "./Options.tsx";
import { Feedback } from "./Feedback.tsx";
import { playAnswerTone } from "./sound.ts";
import { useRoomWords } from "./words.ts";
import { ReportButton } from "./Report.tsx";
const CHUNK = 20;
export type QuickModeProps = {
    section: Section;
    level: Level;
    label?: string;
    lang: Lang;
    questions: Question[];
    list: number[];
    state: State;
    onAnswer: (q: Question, key: Key, dt?: number) => boolean;
    onBack: () => void;
    onStandard: () => void;
    onOpen: (index: number) => void;
    filterBtn: ReactNode;
    onFilter: () => void;
    filtered: boolean;
    children?: ReactNode;
};
export function spokenQuestion(transcript: string | null): string | null {
    const lines = (transcript ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
    while (lines.length && /^[A-D]\.\s/.test(lines[lines.length - 1]))
        lines.pop();
    const last = lines[lines.length - 1];
    return last && last.endsWith("?") ? last : null;
}
export function QuickMode({ section, level, label, lang, questions, list, state, onAnswer, onBack, onStandard, onOpen, filterBtn, onFilter, filtered, children }: QuickModeProps) {
    const w = useRoomWords(lang);
    const [shown, setShown] = useState(CHUNK);
    const [picked, setPicked] = useState<Record<string, Key>>({});
    const [playing, setPlaying] = useState<string | null>(null);
    const lastAt = useRef(Date.now());
    const end = useRef<HTMLDivElement>(null);
    const body = useRef<HTMLDivElement>(null);
    useEffect(() => { setShown(CHUNK); setPlaying(null); body.current?.scrollTo({ top: 0 }); }, [list]);
    useEffect(() => {
        const el = end.current;
        if (!el || shown >= list.length || typeof IntersectionObserver !== "function")
            return;
        const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting))
            setShown((n) => Math.min(list.length, n + CHUNK)); }, { root: body.current, rootMargin: "600px" });
        io.observe(el);
        return () => io.disconnect();
    }, [shown, list.length]);
    const pick = (q: Question, key: Key) => {
        if (picked[q.id])
            return;
        const colour = state.q[q.id]?.s;
        if (colour !== "green" && colour !== "amber")
            onAnswer(q, key, (Date.now() - lastAt.current) / 1000);
        lastAt.current = Date.now();
        setPicked((p) => ({ ...p, [q.id]: key }));
        playAnswerTone(key === q.answer);
    };
    return (<div className="cr cq" data-mode="practice" data-section={section}>
      <RoomBar className="cr-head" lang={lang} left={<>
          <BackLink onClick={onBack} label={w.back} word={false}/>
          <div className="cr-title-block">
            <h1 className="cr-title sim-caps">
              <span className="desk-only cr-title-text">{w[section]} · {label ?? level}</span>
              <span className="mob-only cr-title-code num"><b><Icon name={section} size={16}/>{section.toUpperCase()}</b></span>
            </h1>
          </div>
        </>} centre={<span className="cq-count num">{w.quick} · {w.nQuestions(list.length)}{filtered ? ` · ${w.filtered}` : ""}</span>} right={<>
          {filterBtn}
          <button type="button" className="cr-more-btn mob-only" aria-label={w.filter} aria-haspopup="dialog" onClick={onFilter}><Icon name="filter" size={20}/></button>
          <Button size="sm" icon="bolt" className="cr-quick" aria-pressed="true" title={w.quickOff} onClick={onStandard}><span className="desk-only">{w.quickOff}</span></Button>
        </>}/>
      <div className="cq-body" ref={body}>
        <ol className="cq-list">
          {list.slice(0, shown).map((i) => (<Card key={questions[i].id} q={questions[i]} n={i + 1} section={section} lang={lang} colour={state.q[questions[i].id]?.s ?? "grey"} chosen={picked[questions[i].id] ?? null} onPick={(k) => pick(questions[i], k)} playing={playing === questions[i].id} onPlay={() => setPlaying(questions[i].id)} onOpen={() => onOpen(i)}/>))}
        </ol>
        {shown < list.length && <div ref={end} className="skeleton cq-more" aria-hidden="true"/>}
      </div>
      {children}
    </div>);
}
type CardProps = {
    q: Question;
    n: number;
    section: Section;
    lang: Lang;
    colour: "grey" | "green" | "red" | "amber";
    chosen: Key | null;
    onPick: (k: Key) => void;
    playing: boolean;
    onPlay: () => void;
    onOpen: () => void;
};
function Card({ q, n, section, lang, colour, chosen, onPick, playing, onPlay, onOpen }: CardProps) {
    const w = useRoomWords(lang);
    const [open, setOpen] = useState<"text" | "hint" | null>(null);
    const player = useRef<PlayerHandle | null>(null);
    const co = section === "co";
    const question = useMemo(() => (co ? spokenQuestion(q.transcript) ?? q.stem : q.stem), [co, q]);
    const answered = chosen !== null;
    const hasText = co ? !!q.transcript : !!q.passage;
    const toggle = (what: "text" | "hint") => setOpen((o) => (o === what ? null : what));
    return (<li className="card cq-card" data-tone={colour}>
      <header className="cq-head">
        <span className="cr-disc" data-tone={colour} aria-label={`${n} · ${w.legend[colour]}`}>{n}</span>
        <p className="cq-q" lang="fr">{question}</p>
        {co && !playing && <Button size="sm" icon="play" className="cq-listen" onClick={onPlay}>{w.listen}</Button>}
      </header>
      {co && playing && <Player ref={player} src={q.audio ?? ""} resetKey={q.id} maxPlays={null} scrubber autoplay lang={lang}/>}
      {co && playing && <Caution caution={q.caution} lang={lang}/>}
      {q.image && <img className="cr-picture cq-picture" src={q.image} alt="" loading="lazy"/>}
      <Options options={q.options} chosen={chosen} answer={q.answer} reveal={answered} disabled={answered} english={false} lang={lang} onPick={onPick}/>
      <Feedback q={q} chosen={chosen} shown={answered} english={false} lang={lang}/>
      <div className="cq-links">
        <button type="button" className="cq-link" aria-expanded={open === "text"} disabled={!hasText} onClick={() => toggle("text")}>{co ? w.transcript : w.fullText}<Icon name="chevronDown" size={14} className={open === "text" ? "flipy" : ""}/></button>
        <button type="button" className="cq-link" aria-expanded={open === "hint"} disabled={!q.hint} onClick={() => toggle("hint")}>{w.hint}<Icon name="chevronDown" size={14} className={open === "hint" ? "flipy" : ""}/></button>
        <button type="button" className="cq-link cq-open" onClick={onOpen}>{w.openQuestion}<Icon name="arrowRight" size={14}/></button>
        <ReportButton q={q} lang={lang} className="cq-report"/>
      </div>
      {open === "text" && (co
            ? <div className="cq-reveal"><Transcript text={q.transcript} textEn={null} words={playing ? q.words : null} segments={playing ? q.segments : null} english={false} lang={lang} player={player}/></div>
            : <div className="cq-reveal"><Passage text={q.passage} textEn={null} english={false} highlight={answered ? q.keySentence : null} highlightEn={null}/></div>)}
      {open === "hint" && <div className="cq-reveal"><Hint hint={q.hint} english={false} lang={lang}/></div>}
    </li>);
}
