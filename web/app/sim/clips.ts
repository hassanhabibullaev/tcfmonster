export type Clip = {
    clipId: string;
    sessionId: string;
    taskNo: number;
    blob: Blob;
    durationS: number;
    savedAt: number;
};
const DB = "tcfm-clips";
const STORE = "clips";
export const CLIP_TTL_MS = 30 * 24 * 3600 * 1000;
export const UPLOAD_BUDGET = 19 * 1024 * 1024;
export const newClipId = () => `c_${Date.now().toString(36)}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
function openDb(): Promise<IDBDatabase | null> {
    return new Promise((resolve) => {
        try {
            if (typeof indexedDB === "undefined")
                return resolve(null);
            const req = indexedDB.open(DB, 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(STORE)) {
                    const st = db.createObjectStore(STORE, { keyPath: "clipId" });
                    st.createIndex("session", "sessionId");
                    st.createIndex("savedAt", "savedAt");
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
            req.onblocked = () => resolve(null);
        }
        catch {
            resolve(null);
        }
    });
}
function run<T>(mode: IDBTransactionMode, f: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
    return openDb().then((db) => new Promise<T | null>((resolve) => {
        if (!db)
            return resolve(null);
        try {
            const tx = db.transaction(STORE, mode);
            const req = f(tx.objectStore(STORE));
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
            tx.oncomplete = () => db.close();
            tx.onerror = () => db.close();
        }
        catch {
            resolve(null);
        }
    }));
}
export type KeptClip = "ok" | "full" | "none";
export async function keepClip(c: Omit<Clip, "savedAt">): Promise<KeptClip> {
    const db = await openDb();
    if (!db)
        return "none";
    return new Promise<KeptClip>((resolve) => {
        const full = (e: DOMException | null | undefined) => (e?.name === "QuotaExceededError" ? "full" : "none");
        try {
            const tx = db.transaction(STORE, "readwrite");
            tx.objectStore(STORE).put({ ...c, savedAt: Date.now() } satisfies Clip);
            tx.oncomplete = () => { db.close(); resolve("ok"); };
            tx.onerror = () => { db.close(); resolve(full(tx.error)); };
            tx.onabort = () => { db.close(); resolve(full(tx.error)); };
        }
        catch (e) {
            db.close();
            resolve(full(e as DOMException));
        }
    });
}
export async function dropSessionClips(sessionId: string): Promise<void> {
    const keys = (await run("readonly", (s) => s.index("session").getAllKeys(sessionId))) as IDBValidKey[] | null;
    for (const k of keys ?? [])
        await run("readwrite", (s) => s.delete(k));
}
export async function getClip(clipId: string): Promise<Clip | null> {
    const c = (await run("readonly", (s) => s.get(clipId))) as Clip | null;
    return c && c.blob instanceof Blob ? c : null;
}
export async function clipsOf(sessionId: string, taskNo?: number): Promise<Clip[]> {
    const all = (await run("readonly", (s) => s.index("session").getAll(sessionId))) as Clip[] | null;
    return (all ?? []).filter((c) => c.blob instanceof Blob && (taskNo == null || c.taskNo === taskNo)).sort((a, b) => a.savedAt - b.savedAt);
}
export async function presentClips(ids: string[]): Promise<Set<string>> {
    const out = new Set<string>();
    for (const id of ids)
        if (await getClip(id))
            out.add(id);
    return out;
}
export async function sweepClips(): Promise<void> {
    const limit = Date.now() - CLIP_TTL_MS;
    const old = (await run("readonly", (s) => s.index("savedAt").getAllKeys(IDBKeyRange.upperBound(limit)))) as IDBValidKey[] | null;
    for (const k of old ?? [])
        await run("readwrite", (s) => s.delete(k));
}
