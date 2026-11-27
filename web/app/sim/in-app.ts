export function inAppBrowser(ua = typeof navigator === "undefined" ? "" : navigator.userAgent, win: unknown = typeof window === "undefined" ? {} : window): boolean {
    const w = win as {
        TelegramWebviewProxy?: unknown;
        TelegramWebview?: unknown;
    };
    return /Telegram|FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|musical_ly|TikTok|BytedanceWebview|; wv\)/i.test(ua) || !!(w.TelegramWebviewProxy || w.TelegramWebview);
}
