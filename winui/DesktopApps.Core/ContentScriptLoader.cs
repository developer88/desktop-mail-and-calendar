using System.Text;

namespace DesktopApps.Core;

public static class ContentScriptLoader
{
    /// <summary>
    /// Builds a read-only WebView2 initialization script that respects isAuthFlow()
    /// (keeping accounts.google.com / myaccount.google.com 100% untouched) and
    /// forwards title/unread/notification/theme updates to the WinUI 3 host via window.chrome.webview.postMessage.
    /// </summary>
    public static string BuildWebViewBridgeScript(AppKind kind)
    {
        var sb = new StringBuilder();
        sb.AppendLine("""
        (function() {
            if (window.top !== window.self) return;
            if (window.__desktopWinUIBridgeInstalled) return;
            window.__desktopWinUIBridgeInstalled = true;

            function isGoogleHost(h) {
                if (!h) return false;
                const baseDomains = [
                    'google.com', 'googleapis.com', 'gstatic.com', 'googleusercontent.com',
                    'googlevideo.com', 'googlecode.com', 'googleblog.com',
                    'ggpht.com', 'gvt1.com', 'gvt2.com',
                    'youtube.com', 'youtu.be', 'ytimg.com', 'g.co'
                ];
                for (const d of baseDomains) {
                    if (h === d || h.endsWith('.' + d)) return true;
                }
                const parts = h.split('.');
                if (parts.length >= 2 && parts[parts.length - 2] === 'google' && parts[parts.length - 1].length === 2) return true;
                const slds = new Set(['co', 'com', 'net', 'org', 'edu', 'ac']);
                if (parts.length >= 3 && parts[parts.length - 3] === 'google' && slds.has(parts[parts.length - 2]) && parts[parts.length - 1].length === 2) return true;
                return false;
            }

            function isAuthFlow() {
                const h = (location.hostname || '').toLowerCase();
                const p = (location.pathname || '').toLowerCase();
                if ((isGoogleHost(h) && (h.startsWith('accounts.google.') || h.startsWith('myaccount.google.') || h.startsWith('consent.google.')))
                    || h.endsWith('.accounts.google.com')
                    || h === 'accounts.youtube.com'
                    || h === 'gds.google.com') {
                    return true;
                }
                return isGoogleHost(h) && p.startsWith('/accounts');
            }

            if (isAuthFlow()) {
                return; // Keep Google authentication flows 100% untouched
            }

            function postToHost(type, payload) {
                try {
                    if (window.chrome && window.chrome.webview) {
                        window.chrome.webview.postMessage(JSON.stringify({ type, payload }));
                    }
                } catch (_) {}
            }

            let lastTitle = '';
            function reportTitle() {
                if (document.title && document.title !== lastTitle) {
                    lastTitle = document.title;
                    postToHost('title_changed', { title: lastTitle });
                }
            }

            // Read-only light/dark header theme detection (runs once on load and on color-scheme change, no polling)
            let lastBg = '';
            function reportTheme() {
                try {
                    const header = document.querySelector('header[role="banner"]') || document.querySelector('header');
                    let el = header;
                    let bg = '';
                    while (el && el !== document.documentElement) {
                        const cs = getComputedStyle(el);
                        if (cs && cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
                            bg = cs.backgroundColor;
                            break;
                        }
                        el = el.parentElement;
                    }
                    if (!bg && document.body) {
                        bg = getComputedStyle(document.body).backgroundColor || '';
                    }
                    if (bg && bg !== lastBg) {
                        lastBg = bg;
                        postToHost('theme_changed', { backgroundColor: bg });
                    }
                } catch (_) {}
            }

            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', () => { reportTitle(); reportTheme(); reportAccount(); }, { once: true });
            } else {
                reportTitle();
                reportTheme();
                reportAccount();
            }

            if (window.matchMedia) {
                try {
                    const mq = window.matchMedia('(prefers-color-scheme: dark)');
                    if (mq.addEventListener) {
                        mq.addEventListener('change', () => { lastBg = ''; reportTheme(); });
                    }
                } catch (_) {}
            }

            let lastAccount = '';
            let lastAvatar = '';
            function reportAccount() {
                try {
                    const btn = document.querySelector('a[aria-label*="@"][href*="accounts.google.com"], a[aria-label*="@"][href*="SignOutOptions"], button[aria-label*="@"]');
                    if (!btn) return;
                    const label = btn.getAttribute('aria-label') || '';
                    const match = label.match(/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/);
                    const img = btn.querySelector('img.gbii, img[src*="googleusercontent.com/a/"], img[src*="googleusercontent.com/ogw/"], img[src*="googleusercontent.com/"]')
                        || document.querySelector('a[aria-label*="@"] img.gbii, a[href*="SignOutOptions"] img.gbii, img[src*="googleusercontent.com/a/"], img[src*="googleusercontent.com/ogw/"]')
                        || Array.from(btn.querySelectorAll('img')).find(el => {
                            const s = (el.currentSrc || el.src || '').toLowerCase();
                            return s.startsWith('https://') && !s.includes('gstatic.com') && !s.includes('ring') && !s.includes('border');
                        })
                        || null;
                    const rawSrc = img ? (img.currentSrc || img.src || '') : '';
                    const avatarUrl = (typeof rawSrc === 'string' && rawSrc.startsWith('https://')) ? rawSrc : '';
                    if (match && match[1] && (match[1] !== lastAccount || (avatarUrl && avatarUrl !== lastAvatar))) {
                        lastAccount = match[1];
                        if (avatarUrl) lastAvatar = avatarUrl;
                        postToHost('account_detected', { email: lastAccount, avatarUrl: lastAvatar });
                    }
                } catch (_) {}
            }

            const titleEl = document.querySelector('title');
            if (titleEl) {
                new MutationObserver(reportTitle).observe(titleEl, { childList: true, characterData: true, subtree: true });
            }
            setInterval(() => { reportTitle(); reportAccount(); }, 2000);

            // Bridge Web Notifications to native Windows 11 Toast notifications
            const NativeNotification = window.Notification;
            if (NativeNotification) {
                window.Notification = function(title, options) {
                    postToHost('web_notification', {
                        title: String(title || ''),
                        body: String((options && options.body) || '')
                    });
                    return { close: function() {} };
                };
                window.Notification.permission = 'granted';
                window.Notification.requestPermission = function() { return Promise.resolve('granted'); };
            }
        })();
        """);

        return sb.ToString();
    }
}
