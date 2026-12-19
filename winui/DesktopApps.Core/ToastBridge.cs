using System;
using System.IO;
using System.Security;
using Windows.Data.Xml.Dom;
using Windows.UI.Notifications;

namespace DesktopApps.Core;

public static class ToastBridge
{
    public static string? ExtractVideoCallUrl(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        foreach (var rawWord in text.Split([' ', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries))
        {
            var trimmed = rawWord.Trim('(', '<', '[', '{', '"', '\'', ')', '>', ']', '}', '.', ',', ';', '!', '?');
            if (string.IsNullOrEmpty(trimmed)) continue;

            var candidate = !trimmed.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                && !trimmed.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                ? $"https://{trimmed}"
                : trimmed;

            if (!Uri.TryCreate(candidate, UriKind.Absolute, out var uri)) continue;
            if (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp) continue;
            if (!string.IsNullOrEmpty(uri.UserInfo)) continue;

            var host = uri.Host.ToLowerInvariant();
            var path = uri.AbsolutePath;

            var isMeet = host == "meet.google.com" && path.Length > 1;
            var isZoom = (host == "zoom.us" || host.EndsWith(".zoom.us", StringComparison.Ordinal))
                && (path.StartsWith("/j/", StringComparison.OrdinalIgnoreCase) && path.Length > 3
                    || path.StartsWith("/my/", StringComparison.OrdinalIgnoreCase) && path.Length > 4);
            var isTeams = (host == "teams.microsoft.com" && path.StartsWith("/l/meetup-join/", StringComparison.OrdinalIgnoreCase) && path.Length > 15)
                || (host == "teams.live.com" && path.StartsWith("/meet/", StringComparison.OrdinalIgnoreCase) && path.Length > 6);
            var isWebex = (host == "webex.com" || host.EndsWith(".webex.com", StringComparison.Ordinal))
                && ((path.StartsWith("/meet/", StringComparison.OrdinalIgnoreCase) && path.Length > 6)
                    || path.EndsWith("/j.php", StringComparison.OrdinalIgnoreCase));
            var isJitsi = host == "meet.jit.si" && path.Length > 1;

            if (isMeet || isZoom || isTeams || isWebex || isJitsi)
            {
                return uri.AbsoluteUri;
            }
        }
        return null;
    }

    public static (string Title, string Body, string Attribution) FormatToastContent(string appName, string rawTitle, string rawBody)
    {
        var t = (rawTitle ?? string.Empty).Trim();
        var b = (rawBody ?? string.Empty).Trim();
        var isCalendar = string.Equals(appName, "Desktop Calendar", StringComparison.OrdinalIgnoreCase);
        var defaultAttr = isCalendar ? "Calendar" : "Inbox";

        if (string.IsNullOrEmpty(t) || string.Equals(t, appName, StringComparison.OrdinalIgnoreCase))
        {
            if (b.Contains("Notifications are working", StringComparison.OrdinalIgnoreCase))
            {
                return ("Notifications Enabled", b, isCalendar ? "Calendar" : "Mail");
            }
            return (isCalendar ? "Upcoming Event" : "New Mail Notification", b, defaultAttr);
        }

        return (t, b, defaultAttr);
    }

    public static bool ShowNotification(
        DesktopAppConfig config,
        string title,
        string body,
        string? accountLabel = null,
        Action? onOpenApp = null)
    {
        try
        {
            if (OperatingSystem.IsWindows())
            {
                AumidAndProtocolRegistrar.InitializeAumidAndWindowProperties(config, IntPtr.Zero);
            }

            var (fmtTitle, fmtBody, defaultAttr) = FormatToastContent(config.Title, title, body);
            var attribution = !string.IsNullOrWhiteSpace(accountLabel) && accountLabel != "default"
                ? $"{defaultAttr} • {accountLabel}"
                : defaultAttr;

            var appPng = Path.Combine(config.DataDirectory, "app.png");
            var imageXml = File.Exists(appPng)
                ? $"<image placement=\"appLogoOverride\" hint-crop=\"none\" src=\"{EscapeXml(new Uri(appPng).AbsoluteUri)}\"/>"
                : string.Empty;

            var bodyXml = string.IsNullOrEmpty(fmtBody) ? string.Empty : $"<text>{EscapeXml(fmtBody)}</text>";
            var videoUrl = ExtractVideoCallUrl(body) ?? ExtractVideoCallUrl(title);

            var actionsXml = !string.IsNullOrWhiteSpace(videoUrl)
                ? $"<actions><action content=\"Join Video Call\" arguments=\"join:{EscapeXml(videoUrl)}\" activationType=\"foreground\"/><action content=\"{EscapeXml(config.OpenLabel)}\" arguments=\"open\" activationType=\"foreground\"/></actions>"
                : $"<actions><action content=\"{EscapeXml(config.OpenLabel)}\" arguments=\"open\" activationType=\"foreground\"/></actions>";

            var xml = $"""
                <toast launch="open" activationType="foreground">
                    <visual>
                        <binding template="ToastGeneric">
                            {imageXml}
                            <text>{EscapeXml(fmtTitle)}</text>
                            {bodyXml}
                            <text placement="attribution">{EscapeXml(attribution)}</text>
                        </binding>
                    </visual>
                    {actionsXml}
                </toast>
                """;

            var xmlDoc = new XmlDocument();
            xmlDoc.LoadXml(xml);

            var toast = new ToastNotification(xmlDoc);
            toast.Activated += (_, args) =>
            {
                var activatedArgs = (args as ToastActivatedEventArgs)?.Arguments ?? "open";
                if (activatedArgs.StartsWith("join:", StringComparison.OrdinalIgnoreCase))
                {
                    AutostartAndAssociationHelper.OpenExternalUrl(activatedArgs[5..]);
                }
                else
                {
                    onOpenApp?.Invoke();
                }
            };

            ToastNotificationManager.CreateToastNotifier(config.AppId).Show(toast);
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static string EscapeXml(string s) => SecurityElement.Escape(s) ?? string.Empty;
}
