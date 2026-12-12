import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Icon } from "../../ui/ui.tsx";
import { linkProps } from "../../ui/router.ts";
import { useT, type Lang } from "../i18n.ts";
import { useMe } from "../main.tsx";
import { dueReleases } from "../release-due.ts";
import "./release.css";
const SEEN_KEY = "tcfm.release";
export const CONTACT_TG = "https://t.me/tcfmonsteradmin";
type Release = {
    id: string;
    also?: string[];
    date: string;
    forNew: boolean;
    party: boolean;
    row: Record<Lang, ReactNode>;
};
const RELEASES: Release[] = [
    {
        id: "2026-12-12", date: "2026-12-12", forNew: false, party: false,
        row: {
            fr: <>Des bugs corrigés, <a {...linkProps("/co")}>vos questions fausses réunies</a>, 18 questions corrigées</>,
            en: <>Bug fixes, <a {...linkProps("/co")}>your wrong answers in one place</a>, 18 questions fixed</>,
        },
    },
    {
        id: "2026-11-27", date: "2026-11-27", forNew: true, party: true,
        row: {
            fr: <>Grande mise à jour : des bugs corrigés, vitesse de lecture, <a {...linkProps("/co/exam")}>Entraînement libre</a>, fin de la bêta</>,
            en: <>A big update: bug fixes, playback speed, <a {...linkProps("/co/exam")}>free practice</a>, out of beta</>,
        },
    },
    {
        id: "2026-11-23", date: "2026-11-23", forNew: true, party: true,
        row: {
            fr: <><a {...linkProps("/co/exam")}>Examen d'écoute n° 44</a>, filtre par couleur et Mode rapide, 4 questions corrigées</>,
            en: <><a {...linkProps("/co/exam")}>Listening exam no. 44</a>, colour filter and Quick mode, 4 questions fixed</>,
        },
    },
    {
        id: "2026-11-18", date: "2026-11-18", forNew: true, party: true,
        row: {
            fr: <><a {...linkProps("/co/exam")}>Examen d'écoute n° 43</a>, l'écrit sans chrono, des bugs corrigés</>,
            en: <><a {...linkProps("/co/exam")}>Listening exam no. 43</a>, writing without the timer, bug fixes</>,
        },
    },
    {
        id: "2026-11-12", date: "2026-11-12", forNew: false, party: false,
        row: { fr: "Messages, des bugs corrigés, 4 questions corrigées", en: "Messages, bug fixes, 4 questions fixed" },
    },
    {
        id: "2026-11-11", also: ["2026-11-11-2"], date: "2026-11-11", forNew: true, party: true,
        row: {
            fr: <>Six nouveaux examens : <a {...linkProps("/co/exam")}>écoute n° 41–42</a>, <a {...linkProps("/ce/exam")}>lecture n° 41–44</a>, et 230 questions</>,
            en: <>Six new exams: <a {...linkProps("/co/exam")}>listening no. 41–42</a>, <a {...linkProps("/ce/exam")}>reading no. 41–44</a>, and 230 questions</>,
        },
    },
];
const readSeen = () => { try {
    return localStorage.getItem(SEEN_KEY);
}
catch {
    return null;
} };
const WORDS = {
    fr: {
        tag: "Nouveautés", earlier: "Aussi depuis votre dernière visite", all: "Tout voir", ok: "C'est parti !", got: "Compris",
        report: "Une erreur dans une question ? « Signaler un problème » en haut à droite de la question (dans ⋯ sur téléphone). Autre chose ? Écrivez-nous dans",
        reportTail: "ou sur Telegram :", messages: "Messages",
    },
    en: {
        tag: "What's new", earlier: "Also since your last visit", all: "See everything", ok: "Let's go!", got: "Got it",
        report: "A mistake in a question? « Report a problem » at the top right of the question (in ⋯ on a phone). Anything else? Write to us in",
        reportTail: "or on Telegram:", messages: "Messages",
    },
};
const EXAMS = {
    fr: { title: "Six nouveaux examens !", co: ["nouveaux examens", "de compréhension orale", "n° 41 et 42"], ce: ["nouveaux examens", "de compréhension écrite", "n° 41 à 44"], practice: (n: number) => `${n} nouvelles questions uniques à l'entraînement, de A1 à C2` },
    en: { title: "Six new exams!", co: ["new exams", "in listening", "no. 41 and 42"], ce: ["new exams", "in reading", "no. 41 to 44"], practice: (n: number) => `${n} new unique practice questions, from A1 to C2` },
};
const CARDS = [{ n: 2, s: "co", to: "/co/exam" }, { n: 4, s: "ce", to: "/ce/exam" }] as const;
function ExamsBody({ lang, close }: {
    lang: Lang;
    close: () => void;
}) {
    const w = EXAMS[lang];
    return (<>
      <h2 id="release-title">{w.title}</h2>
      <div className="release-cards">
        {CARDS.map(({ n, s, to }) => {
            const [what, section, which] = w[s];
            const link = linkProps(to);
            return (<a key={s} className="release-card" data-s={s} href={link.href} onClick={(e) => { close(); link.onClick(e); }}>
              <span className="release-card-icon"><Icon name={s} size={20}/></span>
              <b className="release-card-n num">{n}</b>
              <span className="release-card-what">{what}<br />{section}</span>
              <span className="release-card-which num">{which}</span>
            </a>);
        })}
      </div>
      <p className="release-more"><Icon name="spark" size={16}/>{w.practice(230)}</p>
    </>);
}
const NOV12 = {
    fr: {
        title: "Une messagerie avec nous",
        points: [
            { icon: "chat", b: "Messages", t: "Écrivez-nous directement dans l'app. Vos signalements sur les questions y arrivent aussi, avec notre réponse.", to: "/messages", go: "Ouvrir" },
            { icon: "check", b: "Bugs corrigés", t: "À l'entraînement, en mode libre, juste ou faux s'affiche dès votre réponse, sans compte à rebours au départ, et « Recommencer le niveau » est maintenant dans le niveau. À l'oral, en Tâche 2, l'échange démarre plus sûrement après la préparation." },
            { icon: "flag", b: "4 questions corrigées", t: "Grâce à vos signalements, et des questions d'écoute présentes deux fois à l'entraînement n'en font plus qu'une, votre progression gardée. Merci !" },
        ],
    },
    en: {
        title: "Messages with us",
        points: [
            { icon: "chat", b: "Messages", t: "Write to us right in the app. Your reports on questions come there too, with our answer.", to: "/messages", go: "Open" },
            { icon: "check", b: "Bug fixes", t: "In practice, in free mode, right or wrong shows as soon as you answer, with no countdown at the start, and « Start level over » now sits inside the level. In speaking, in Tâche 2, the exchange starts more reliably after the preparation." },
            { icon: "flag", b: "4 questions fixed", t: "Thanks to your reports, and listening questions that were twice in practice are now one each, your progress kept. Thank you!" },
        ],
    },
} as const;
function Nov12Body({ lang, close }: {
    lang: Lang;
    close: () => void;
}) {
    const w = NOV12[lang];
    return (<>
      <h2 id="release-title">{w.title}</h2>
      <ul className="release-points">
        {w.points.map((p) => {
            const link = "to" in p ? linkProps(p.to) : null;
            return (<li key={p.b}>
              <span className="release-point-icon"><Icon name={p.icon} size={18}/></span>
              <span><b>{p.b}</b> {p.t}{link && "go" in p && <> <a href={link.href} onClick={(e) => { close(); link.onClick(e); }}>{p.go} →</a></>}</span>
            </li>);
        })}
      </ul>
    </>);
}
const NOV18 = {
    fr: {
        title: "Un nouvel examen d'écoute !",
        points: [
            { icon: "co", b: "Examen d'écoute n° 43", t: "39 nouvelles questions, aussi à l'entraînement, de A1 à C2, avec indices, traductions et explications.", to: "/co/exam", go: "Commencer" },
            { icon: "clock", b: "Écrire sans chrono", t: "Sur la page de lancement de l'expression écrite, choisissez « Sans chrono » : pas de compte à rebours, vous rendez quand vous voulez, la correction est la même.", to: "/ee", go: "Essayer" },
            { icon: "check", b: "Bugs corrigés", t: "Vous nous avez dit qu'à l'oral l'examinatrice parlait parfois deux fois, ou que la tâche suivante démarrait sans sujet : c'est réglé, et le simulateur tient mieux sur téléphone. À l'écrit, le chrono et la correction sont plus fiables." },
            { icon: "flag", b: "Questions corrigées", t: "Grâce à vos signalements, trois questions sont rectifiées, et un enregistrement abîmé est maintenant signalé sous le lecteur. Merci !" },
        ],
    },
    en: {
        title: "A new listening exam!",
        points: [
            { icon: "co", b: "Listening exam no. 43", t: "39 new questions, also in practice, from A1 to C2, with hints, translations and explanations.", to: "/co/exam", go: "Start" },
            { icon: "clock", b: "Write without the timer", t: "On the writing setup page pick “No timer”: no countdown, hand in when you like, the same marking.", to: "/ee", go: "Try it" },
            { icon: "check", b: "Bug fixes", t: "You told us that in speaking the examiner sometimes talked twice, or the next task started without its subject: that's fixed, and the simulator holds up better on phones. In writing, the clock and the marking are more reliable." },
            { icon: "flag", b: "Questions fixed", t: "Thanks to your reports, three questions are corrected, and a damaged recording is now flagged under the player. Thank you!" },
        ],
    },
} as const;
const NOV27 = {
    fr: {
        title: "Grande mise à jour",
        groups: [
            { h: "Bugs corrigés", points: [
                    { icon: "laptop", b: "Le site ne s'ouvrait plus", t: "Une dizaine d'entre vous nous l'ont écrit, captures à l'appui. Nous avons corrigé les causes trouvées ; si cela vous arrive encore, dites-le-nous." },
                    { icon: "volume", b: "L'examinatrice parlait trop fort", t: "Sa voix est plus douce, et un curseur de volume est à portée de main." },
                    { icon: "clock", b: "Examens d'écoute", t: "Les dernières questions manquaient parfois de temps : chaque série a maintenant le temps qu'il lui faut." },
                    { icon: "check", b: "Et une quarantaine de petits bugs", t: "qui pouvaient vous gêner pendant vos révisions." },
                ] },
            { h: "Nouveautés", points: [
                    { icon: "play", b: "Vitesse de lecture", t: "Ralentissez ou accélérez les enregistrements, de 0,5× à 2×." },
                    { icon: "co", b: "Entraînement libre", t: "Une série d'examen entière à votre rythme, sans chronomètre, avec transcription, indice et traduction.", to: "/co/exam", go: "Essayer" },
                ] },
        ],
        end: {
            h: "tcf.monster sort de la bêta",
            stats: [["85+", "bugs corrigés"], ["45", "questions corrigées"], ["8", "nouveautés"]],
            t: "Voilà ce que vos retours ont permis depuis le lancement en octobre. Merci ! Et ça continue : signalez les bugs et les erreurs dans les questions, proposez des idées, nous ferons de notre mieux pour les réaliser.",
        },
    },
    en: {
        title: "A big update",
        groups: [
            { h: "Bug fixes", points: [
                    { icon: "laptop", b: "The site would not open", t: "About ten of you wrote to us, with screenshots. We fixed the causes we found; if it still happens to you, tell us." },
                    { icon: "volume", b: "The examiner was far too loud", t: "Her voice is softer, and a volume slider is at hand." },
                    { icon: "clock", b: "Listening exams", t: "The last questions sometimes ran out of time: each series now has the time it needs." },
                    { icon: "check", b: "And about forty small bugs", t: "that could get in the way while you study." },
                ] },
            { h: "New", points: [
                    { icon: "play", b: "Playback speed", t: "Slow down or speed up recordings, from 0.5× to 2×." },
                    { icon: "co", b: "Free practice", t: "A whole exam series at your own pace, no timer, with transcript, hint and translation.", to: "/co/exam", go: "Try it" },
                ] },
        ],
        end: {
            h: "tcf.monster is out of beta",
            stats: [["85+", "bugs fixed"], ["45", "questions fixed"], ["8", "new features"]],
            t: "That is what your feedback made possible since the launch in October. Thank you! And it goes on: report bugs and mistakes in questions, suggest ideas, and we will do our best to build them.",
        },
    },
} as const;
function Nov27Body({ lang, close }: {
    lang: Lang;
    close: () => void;
}) {
    const w = NOV27[lang];
    return (<>
      <h2 id="release-title">{w.title}</h2>
      {w.groups.map((g) => (<div key={g.h} className="release-group">
          <h3>{g.h}</h3>
          <ul className="release-points">
            {g.points.map((p) => {
                const link = "to" in p ? linkProps(p.to) : null;
                return (<li key={p.b}>
                  <span className="release-point-icon"><Icon name={p.icon} size={18}/></span>
                  <span><b>{p.b}</b> {p.t}{link && "go" in p && <> <a href={link.href} onClick={(e) => { close(); link.onClick(e); }}>{p.go} →</a></>}</span>
                </li>);
            })}
          </ul>
        </div>))}
      <div className="release-end">
        <h3>{w.end.h}</h3>
        <div className="release-stats">{w.end.stats.map(([n, l]) => <span key={l}><b>{n}</b>{l}</span>)}</div>
        <p>{w.end.t}</p>
      </div>
    </>);
}
const NOV23 = {
    fr: {
        title: "Un nouvel examen d'écoute !",
        points: [
            { icon: "co", b: "Examen d'écoute n° 44", t: "39 nouvelles questions, aussi à l'entraînement, de A1 à C2, avec indices, traductions et explications.", to: "/co/exam", go: "Commencer" },
            { icon: "filter", b: "Filtrer par couleur", t: "À l'entraînement, n'affichez que les questions nouvelles, justes, fausses ou corrigées : par exemple seulement les fausses, pour réviser. Vous nous l'aviez demandé !" },
            { icon: "bolt", b: "Mode rapide", t: "Toutes les questions d'un niveau sur une seule page, à parcourir d'un trait." },
            { icon: "flag", b: "4 questions corrigées", t: "Grâce à vos signalements. Merci !" },
        ],
    },
    en: {
        title: "A new listening exam!",
        points: [
            { icon: "co", b: "Listening exam no. 44", t: "39 new questions, also in practice, from A1 to C2, with hints, translations and explanations.", to: "/co/exam", go: "Start" },
            { icon: "filter", b: "Filter by colour", t: "In practice, show only the new, right, wrong or corrected questions: only the wrong ones to revise, for example. You asked for it!" },
            { icon: "bolt", b: "Quick mode", t: "Every question of a level on one page, to go through in one go." },
            { icon: "flag", b: "4 questions fixed", t: "Thanks to your reports. Thank you!" },
        ],
    },
} as const;
function Nov23Body({ lang, close }: {
    lang: Lang;
    close: () => void;
}) {
    const w = NOV23[lang];
    return (<>
      <h2 id="release-title">{w.title}</h2>
      <ul className="release-points">
        {w.points.map((p) => {
            const link = "to" in p ? linkProps(p.to) : null;
            return (<li key={p.b}>
              <span className="release-point-icon"><Icon name={p.icon} size={18}/></span>
              <span><b>{p.b}</b> {p.t}{link && "go" in p && <> <a href={link.href} onClick={(e) => { close(); link.onClick(e); }}>{p.go} →</a></>}</span>
            </li>);
        })}
      </ul>
    </>);
}
const DEC12 = {
    fr: {
        title: "Des bugs corrigés, grâce à vous",
        points: [
            { icon: "filter", b: "Vos questions fausses, réunies", t: "À l'entraînement d'écoute et de lecture, un bouton rassemble toutes vos réponses fausses, tous niveaux confondus, pour les refaire d'un trait. Vous nous l'aviez demandé !", to: "/co", go: "Essayer" },
            { icon: "co", b: "Écoute", t: "Vous nous avez écrit qu'un enregistrement ne démarrait plus en plein examen. S'il ne se charge pas, il est maintenant relancé, puis la question est passée sans compter. La page d'une série affiche aussi sa vraie durée." },
            { icon: "eo", b: "Expression orale", t: "Vos réponses en français s'écrivaient parfois dans une autre langue : elles sont maintenant toujours réécrites en français avant la correction. Le message « micro refusé » explique comment l'autoriser, et toutes les « Parties » des sujets s'affichent sur ordinateur." },
            { icon: "flag", b: "18 questions corrigées", t: "Grâce à vos signalements. Merci ! Celles dont le texte ou l'enregistrement a changé sont à réessayer dans votre entraînement." },
        ],
    },
    en: {
        title: "Bug fixes, thanks to you",
        points: [
            { icon: "filter", b: "Your wrong answers, in one place", t: "In listening and reading practice, one button gathers every question you got wrong, all levels together, to redo in one go. You asked for it!", to: "/co", go: "Try it" },
            { icon: "co", b: "Listening", t: "You told us a recording stopped starting in the middle of an exam. If it fails to load, it is now tried again, then the question is passed over without counting. A series' page also shows its real length." },
            { icon: "eo", b: "Speaking", t: "Your French answers were sometimes written in another language: they are now always written again in French before the marking. The “microphone refused” message explains how to allow it, and every “Partie” of the topics shows on a computer." },
            { icon: "flag", b: "18 questions fixed", t: "Thanks to your reports. Thank you! Those whose text or recording changed are ready to try again in your practice." },
        ],
    },
} as const;
function Dec12Body({ lang, close }: {
    lang: Lang;
    close: () => void;
}) {
    const w = DEC12[lang];
    return (<>
      <h2 id="release-title">{w.title}</h2>
      <ul className="release-points">
        {w.points.map((p) => {
            const link = "to" in p ? linkProps(p.to) : null;
            return (<li key={p.b}>
              <span className="release-point-icon"><Icon name={p.icon} size={18}/></span>
              <span><b>{p.b}</b> {p.t}{link && "go" in p && <> <a href={link.href} onClick={(e) => { close(); link.onClick(e); }}>{p.go} →</a></>}</span>
            </li>);
        })}
      </ul>
    </>);
}
function Nov18Body({ lang, close }: {
    lang: Lang;
    close: () => void;
}) {
    const w = NOV18[lang];
    return (<>
      <h2 id="release-title">{w.title}</h2>
      <ul className="release-points">
        {w.points.map((p) => {
            const link = "to" in p ? linkProps(p.to) : null;
            return (<li key={p.b}>
              <span className="release-point-icon"><Icon name={p.icon} size={18}/></span>
              <span><b>{p.b}</b> {p.t}{link && "go" in p && <> <a href={link.href} onClick={(e) => { close(); link.onClick(e); }}>{p.go} →</a></>}</span>
            </li>);
        })}
      </ul>
    </>);
}
const BODIES: Record<string, (p: {
    lang: Lang;
    close: () => void;
}) => ReactNode> = { "2026-11-11": ExamsBody, "2026-11-12": Nov12Body, "2026-11-18": Nov18Body, "2026-11-23": Nov23Body, "2026-11-27": Nov27Body, "2026-12-12": Dec12Body };
function useConfetti(on: boolean, canvas: React.RefObject<HTMLCanvasElement | null>) {
    useEffect(() => {
        const c = canvas.current;
        if (!on || !c || matchMedia("(prefers-reduced-motion: reduce)").matches)
            return;
        const ctx = c.getContext("2d");
        if (!ctx)
            return;
        const dpr = Math.min(2, devicePixelRatio || 1);
        const W = innerWidth, H = innerHeight;
        c.width = W * dpr;
        c.height = H * dpr;
        ctx.scale(dpr, dpr);
        const css = getComputedStyle(document.documentElement);
        const colours = ["--accent", "--sun", "--ok", "--amber", "--bad"].map((v) => css.getPropertyValue(v).trim()).filter(Boolean);
        const bits = Array.from({ length: Math.min(180, Math.round(W / 5)) }, (_, i) => {
            const left = i % 2 === 0;
            const angle = (left ? -1 : -1) * (Math.PI / 2) + (left ? 1 : -1) * (0.25 + Math.random() * 0.55);
            const speed = (H / 60) * (0.75 + Math.random() * 0.6);
            return {
                x: left ? W * 0.04 : W * 0.96, y: H + 8,
                vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
                w: 6 + Math.random() * 6, h: 3 + Math.random() * 5, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
                c: colours[i % colours.length] || "#f07a5a", delay: Math.random() * 12, round: Math.random() < 0.3,
            };
        });
        let frame = 0, raf = 0;
        const tick = () => {
            frame++;
            ctx.clearRect(0, 0, W, H);
            let alive = 0;
            for (const b of bits) {
                if (frame < b.delay) {
                    alive++;
                    continue;
                }
                b.vy += 0.32;
                b.vx *= 0.99;
                b.vy *= 0.99;
                b.x += b.vx;
                b.y += b.vy;
                b.r += b.vr;
                if (b.y > H + 20)
                    continue;
                alive++;
                ctx.save();
                ctx.translate(b.x, b.y);
                ctx.rotate(b.r);
                ctx.fillStyle = b.c;
                ctx.globalAlpha = frame > 150 ? Math.max(0, 1 - (frame - 150) / 60) : 1;
                if (b.round) {
                    ctx.beginPath();
                    ctx.arc(0, 0, b.h / 1.4, 0, Math.PI * 2);
                    ctx.fill();
                }
                else
                    ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.r * 2)) + 1);
                ctx.restore();
            }
            if (alive && frame < 210)
                raf = requestAnimationFrame(tick);
            else
                ctx.clearRect(0, 0, W, H);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [on, canvas]);
}
export function ReleaseNote() {
    const { lang } = useT();
    const { me } = useMe();
    const [due] = useState(() => dueReleases(readSeen(), me?.created_at, new Date().toISOString().slice(0, 10), RELEASES));
    const [open, setOpen] = useState(true);
    const ref = useRef<HTMLDialogElement>(null);
    const confetti = useRef<HTMLCanvasElement>(null);
    const show = open && !!me && due.length > 0;
    useEffect(() => { const d = ref.current; if (show && d && !d.open)
        d.showModal(); }, [show]);
    useConfetti(show && due.some((r) => r.party), confetti);
    if (!show)
        return null;
    const w = WORDS[lang];
    const [top, ...older] = due;
    const close = () => { try {
        localStorage.setItem(SEEN_KEY, RELEASES[0].id);
    }
    catch { } ref.current?.close(); setOpen(false); };
    const Body = BODIES[top.id];
    const messages = linkProps("/messages");
    return (<dialog ref={ref} className="release" aria-labelledby="release-title" onClose={close} onClick={(e) => { if (e.target === ref.current)
        close(); }}>
      <canvas ref={confetti} className="release-confetti" aria-hidden="true"/>
      <div className="release-body">
        <span className="release-tag"><span aria-hidden="true">🎉</span>{w.tag}</span>
        <Body lang={lang} close={close}/>
        {older.length > 0 && (<div className="release-earlier">
            <p className="release-earlier-title">{w.earlier}</p>
            <ul>{older.map((r) => <li key={r.id} onClick={(e) => { if ((e.target as HTMLElement).closest("a"))
            close(); }}><span className="release-earlier-date num">{shortDate(r.date, lang)}</span><span>{r.row[lang]}</span></li>)}</ul>
          </div>)}
        <p className="release-report">{w.report} <a href={messages.href} onClick={(e) => { close(); messages.onClick(e); }}>{w.messages}</a> {w.reportTail} <a href={CONTACT_TG} target="_blank" rel="noopener">@tcfmonsteradmin</a></p>
        <div className="release-actions">
          <a className="btn" href="/changes" target="_blank" rel="noopener">{w.all}</a>
          <Button kind="primary" onClick={close}>{top.party ? w.ok : w.got}</Button>
        </div>
      </div>
    </dialog>);
}
const shortDate = (d: string, lang: Lang) => new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "short" }).format(new Date(d + "T12:00:00"));
