using System.Linq;
using System.Text;

namespace DesktopApps.Core;

public static class ContentScriptLoader
{
    private static string ToJsStringArray(string[] items) =>
        "[" + string.Join(", ", items.Select(s => $"'{s}'")) + "]";

    /// <summary>
    /// Builds a read-only WebView2 initialization script that respects isAuthFlow()
    /// (keeping accounts.google.com / myaccount.google.com 100% untouched) and
    /// forwards title/unread/notification/theme updates to the WinUI 3 host via window.chrome.webview.postMessage.
    /// </summary>
    public static string BuildWebViewBridgeScript(AppKind kind, bool notificationsEnabled = true)
    {
        var baseDomainsJs = ToJsStringArray(NavigationPolicy.GoogleBaseDomains);
        var sldsJs = ToJsStringArray(NavigationPolicy.GoogleSecondLevelLabelList);
        var authPrefixesJs = ToJsStringArray(NavigationPolicy.AuthHostPrefixes);
        var authExactHostsJs = ToJsStringArray(NavigationPolicy.AuthExactHosts);
        var authHostSuffixJs = $"'{NavigationPolicy.AuthHostSuffix}'";
        var authPathPrefixJs = $"'{NavigationPolicy.AuthPathPrefix}'";

        var sb = new StringBuilder();
        sb.AppendLine($"window.__desktopNotificationsEnabled = {(notificationsEnabled ? "true" : "false")};");
        sb.AppendLine($$"""
        (function() {
            if (window.top !== window.self) return;
            if (window.__desktopWinUIBridgeInstalled) return;
            window.__desktopWinUIBridgeInstalled = true;

            const GOOGLE_BASE_DOMAINS = {{baseDomainsJs}};
            const GOOGLE_SLDS = new Set({{sldsJs}});
            const AUTH_HOST_PREFIXES = {{authPrefixesJs}};
            const AUTH_EXACT_HOSTS = new Set({{authExactHostsJs}});
            const AUTH_HOST_SUFFIX = {{authHostSuffixJs}};
            const AUTH_PATH_PREFIX = {{authPathPrefixJs}};

            function isGoogleHost(h) {
                if (!h) return false;
                for (const d of GOOGLE_BASE_DOMAINS) {
                    if (h === d || h.endsWith('.' + d)) return true;
                }
                const parts = h.split('.');
                if (parts.length >= 2 && parts[parts.length - 2] === 'google' && parts[parts.length - 1].length === 2) return true;
                if (parts.length >= 3 && parts[parts.length - 3] === 'google' && GOOGLE_SLDS.has(parts[parts.length - 2]) && parts[parts.length - 1].length === 2) return true;
                return false;
            }

            function isAuthFlow() {
                const h = (location.hostname || '').toLowerCase();
                const p = (location.pathname || '').toLowerCase();
                if (isGoogleHost(h) && AUTH_HOST_PREFIXES.some((prefix) => h.startsWith(prefix))) {
                    return true;
                }
                if (h.endsWith(AUTH_HOST_SUFFIX) || AUTH_EXACT_HOSTS.has(h)) {
                    return true;
                }
                return isGoogleHost(h) && p.startsWith(AUTH_PATH_PREFIX);
            }

            if (isAuthFlow()) {
                return; // Keep authentication flows 100% untouched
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
                function getNotificationPermission() {
                    return window.__desktopNotificationsEnabled === false ? 'denied' : 'granted';
                }

                function DesktopNotification(title, options) {
                    if (!(this instanceof DesktopNotification)) {
                        throw new TypeError("Failed to construct 'Notification': Please use the 'new' operator.");
                    }
                    const opts = options || {};
                    const listeners = Object.create(null);
                    this.title = String(title || '');
                    this.body = String(opts.body || '');
                    this.tag = String(opts.tag || '');
                    this.icon = String(opts.icon || '');
                    this.data = opts.data !== undefined ? opts.data : null;
                    this.onclick = null;
                    this.onclose = null;
                    this.onerror = null;
                    this.onshow = null;
                    this._closed = false;

                    this.addEventListener = function(type, listener) {
                        if (typeof listener !== 'function') return;
                        if (!listeners[type]) listeners[type] = [];
                        if (!listeners[type].includes(listener)) listeners[type].push(listener);
                    };
                    this.removeEventListener = function(type, listener) {
                        if (!listeners[type]) return;
                        listeners[type] = listeners[type].filter((fn) => fn !== listener);
                    };
                    this.dispatchEvent = function(event) {
                        if (!event || !event.type) return false;
                        const handler = this['on' + event.type];
                        if (typeof handler === 'function') {
                            try { handler.call(this, event); } catch (_) {}
                        }
                        const list = listeners[event.type];
                        if (list) {
                            for (const fn of list.slice()) {
                                try { fn.call(this, event); } catch (_) {}
                            }
                        }
                        return true;
                    };
                    this.close = function() {
                        if (this._closed) return;
                        this._closed = true;
                        this.dispatchEvent({ type: 'close', target: this });
                    };

                    if (getNotificationPermission() === 'granted') {
                        postToHost('web_notification', {
                            title: this.title,
                            body: this.body
                        });
                        const self = this;
                        Promise.resolve().then(() => {
                            if (!self._closed) self.dispatchEvent({ type: 'show', target: self });
                        });
                    } else {
                        const self = this;
                        Promise.resolve().then(() => {
                            self.dispatchEvent({ type: 'error', target: self });
                        });
                    }
                }

                DesktopNotification.prototype = Object.create(EventTarget ? EventTarget.prototype : Object.prototype);
                DesktopNotification.prototype.constructor = DesktopNotification;
                Object.defineProperty(DesktopNotification, 'permission', {
                    configurable: true,
                    enumerable: true,
                    get: getNotificationPermission
                });
                DesktopNotification.requestPermission = function(callback) {
                    const perm = getNotificationPermission();
                    if (typeof callback === 'function') {
                        try { callback(perm); } catch (_) {}
                    }
                    return Promise.resolve(perm);
                };
                window.Notification = DesktopNotification;
            }
        })();
        """);

        return sb.ToString();
    }
}
