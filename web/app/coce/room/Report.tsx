import { useEffect, useState, type MutableRefObject } from "react";
import { Button, Sheet } from "../../../ui/ui.tsx";
import type { Lang } from "../../i18n.ts";
import { api, ApiError } from "../../api.ts";
import { useToast } from "../../main.tsx";
import { loadLevel, numberOf, type Question } from "../bank.ts";
import { useRoomWords } from "./words.ts";
async function levelNumber(q: Question): Promise<number> {
    try {
        const n = numberOf(await loadLevel(q.section, q.level), q.id);
        if (n > 0)
            return n;
    }
    catch { }
    return q.position ?? 1;
}
export function ReportButton({ q, lang, className, opener }: {
    q: Question;
    lang: Lang;
    className?: string;
    opener?: MutableRefObject<(() => void) | null>;
}) {
    const w = useRoomWords(lang);
    const say = useToast();
    const [open, setOpen] = useState(false);
    const [n, setN] = useState<number | null>(null);
    const [message, setMessage] = useState("");
    const [sending, setSending] = useState(false);
    const [sent, setSent] = useState(false);
    const openSheet = () => { setMessage(""); setOpen(true); void levelNumber(q).then(setN); };
    useEffect(() => { if (opener)
        opener.current = openSheet; });
    useEffect(() => { setSent(false); setN(null); }, [q.id]);
    const send = async () => {
        if (!message.trim() || sending)
            return;
        setSending(true);
        try {
            await api("/disputes", { section: q.section, level: q.level, questionId: q.id, n: n ?? (await levelNumber(q)), message: message.trim() });
            setSent(true);
            setOpen(false);
            say(w.reportSent);
        }
        catch (e) {
            say(e instanceof ApiError && e.data?.error === "daily_cap" ? w.reportCap : w.reportFailed, "bad");
        }
        finally {
            setSending(false);
        }
    };
    return (<>
      <Button size="sm" kind="quiet" icon={sent ? "check" : "flag"} className={`cr-report-q${className ? ` ${className}` : ""}`} onClick={openSheet}>{sent ? `${w.report} · ${w.reported}` : w.report}</Button>
      <Sheet open={open} title={w.report} onClose={() => setOpen(false)} actions={<><Button onClick={() => setOpen(false)}>{w.cancel}</Button><Button kind="primary" icon="send" busy={sending} disabled={!message.trim()} onClick={send}>{w.send}</Button></>}>
        <p className="muted">{n === null ? `${w[q.section]} · ${q.level}` : w.reportRef(w[q.section], q.level, n)}</p>
        <textarea className="note" value={message} onChange={(e) => setMessage(e.target.value)} rows={5} maxLength={2000} aria-label={w.reportMessage}/>
      </Sheet>
    </>);
}
