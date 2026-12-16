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
            if (window.__desktopWinUIBridgeInstalled) return;
            window.__desktopWinUIBridgeInstalled = true;

            function isGoogleHost(h) {
                if (!h) return false;
                const baseDomains = [
                    'google.com', 'googleapis.com', 'gstatic.com', 'googleusercontent.com',
                    'googlevideo.com', 'googlecode.com', 'googleblog.com',
                    'appspot.com', '1e100.net', 'ggpht.com', 'gvt1.com', 'gvt2.com',
                    'youtube.com', 'youtu.be', 'ytimg.com', 'g.co', 'goo.gl'
                ];
                for (const d of baseDomains) {
                    if (h === d || h.endsWith('.' + d)) return true;
                }
                if (h === 'google' || h.endsWith('.google')) return true;
                const parts = h.split('.');
                if (parts.length >= 2 && parts[parts.length - 2] === 'google') return true;
                const slds = new Set(['co', 'com', 'net', 'org', 'edu', 'ac']);
                if (parts.length >= 3 && parts[parts.length - 3] === 'google' && slds.has(parts[parts.length - 2])) return true;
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

            // Read-only Gmail/Calendar header theme sampling for adaptive titlebar
            let headerReadySent = false;
            let lastBg = '';
            let lastBgImage = '';
            function reportTheme() {
                try {
                    const header = document.querySelector('header[role="banner"]') || document.querySelector('header');
                    if (!header) return;
                    if (!headerReadySent) {
                        headerReadySent = true;
                        postToHost('mail_ready', { url: location.href });
                    }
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
                    if (!bg) {
                        bg = getComputedStyle(document.body).backgroundColor || '';
                    }
                    const bodyBgImg = (document.body && getComputedStyle(document.body).backgroundImage) || '';
                    if ((bg && bg !== lastBg) || (bodyBgImg && bodyBgImg !== 'none' && bodyBgImg !== lastBgImage)) {
                        if (bg) lastBg = bg;
                        lastBgImage = bodyBgImg;
                        postToHost('theme_changed', { backgroundColor: bg || lastBg || 'transparent' });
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
            setInterval(() => { reportTitle(); reportTheme(); reportAccount(); }, 2000);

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

    /// <summary>
    /// Builds a script that opens Google Calendar's in-page quick-create event dialog
    /// (focusing an already-open visible dialog, or clicking Create -> Event with 'c' shortcut fallback).
    /// </summary>
    public static string BuildCalendarNewEventScript()
    {
        return """
        (function() {
            function isVisible(el) {
                if (!el || el.hidden) return false;
                if (el.getAttribute('aria-hidden') === 'true' || el.closest('[aria-hidden="true"]')) return false;
                let cur = el;
                while (cur && cur.nodeType === 1) {
                    const cs = getComputedStyle(cur);
                    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
                    cur = cur.parentElement;
                }
                return true;
            }

            const visibleInputs = Array.from(document.querySelectorAll(
                '[role="dialog"] input[aria-label="Add title"], [role="dialog"] input[placeholder*="Add title"], [role="dialog"] input[type="text"]'
            )).filter(isVisible);
            if (visibleInputs.length > 0) {
                visibleInputs[0].focus();
                return 'focused';
            }

            const createSelectors = [
                'button[aria-label="Create"]',
                '[role="button"][aria-label="Create"]',
                '[data-is-create-button]',
                'button[jsname="todz4c"]'
            ];
            let createBtn = null;
            for (const sel of createSelectors) {
                const match = Array.from(document.querySelectorAll(sel)).find(isVisible);
                if (match) { createBtn = match; break; }
            }
            if (!createBtn) {
                createBtn = Array.from(document.querySelectorAll('button[aria-haspopup="menu"], [role="button"][aria-haspopup="menu"]'))
                    .find(el => isVisible(el) && (el.textContent || '').toLowerCase().includes('create')) || null;
            }

            if (createBtn) {
                createBtn.click();
                let attempts = 0;
                const pickEvent = () => {
                    const openedInputs = Array.from(document.querySelectorAll(
                        '[role="dialog"] input[aria-label="Add title"], [role="dialog"] input[placeholder*="Add title"]'
                    )).filter(isVisible);
                    if (openedInputs.length > 0) {
                        openedInputs[0].focus();
                        return;
                    }
                    const eventItem = Array.from(document.querySelectorAll('[role="menuitem"][data-key="event"], [role="menuitem"], [role="menuitemradio"], [role="option"]'))
                        .find(el => {
                            if (!isVisible(el)) return false;
                            if (el.getAttribute('data-key') === 'event') return true;
                            const txt = (el.textContent || '').trim().toLowerCase();
                            return txt === 'event' || (txt.startsWith('event') && !txt.includes('appointment'));
                        });
                    if (eventItem) {
                        eventItem.click();
                        return;
                    }
                    if (++attempts < 5) {
                        setTimeout(pickEvent, 80);
                    }
                };
                setTimeout(pickEvent, 80);
                return 'clicked_create';
            }

            if (document.activeElement && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }
            const opts = { key: 'c', code: 'KeyC', keyCode: 67, which: 67, bubbles: true, cancelable: true };
            (document.body || document.documentElement).dispatchEvent(new KeyboardEvent('keydown', opts));
            (document.body || document.documentElement).dispatchEvent(new KeyboardEvent('keypress', opts));
            (document.body || document.documentElement).dispatchEvent(new KeyboardEvent('keyup', opts));
            return 'key_c';
        })();
        """;
    }
}
