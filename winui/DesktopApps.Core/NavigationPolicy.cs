using System;
using System.Collections.Generic;
using System.Web;

namespace DesktopApps.Core;

public enum UrlCategory
{
    InApp,
    Auth,
    Mailto,
    Webcal,
    External,
}

public static class NavigationPolicy
{
    internal static readonly string[] GoogleBaseDomains =
    [
        "google.com",
        "googleapis.com",
        "gstatic.com",
        "googleusercontent.com",
        "googlevideo.com",
        "googlecode.com",
        "googleblog.com",
        "ggpht.com",
        "gvt1.com",
        "gvt2.com",
        "youtube.com",
        "youtu.be",
        "ytimg.com",
        "g.co",
    ];

    internal static readonly string[] GoogleSecondLevelLabelList = ["co", "com", "net", "org", "edu", "ac"];

    private static readonly HashSet<string> GoogleSecondLevelLabels = new(GoogleSecondLevelLabelList, StringComparer.OrdinalIgnoreCase);

    internal static readonly string[] AuthHostPrefixes =
    [
        "accounts.google.",
        "myaccount.google.",
        "consent.google.",
    ];

    internal static readonly string[] AuthExactHosts =
    [
        "accounts.youtube.com",
        "gds.google.com",
    ];

    internal const string AuthHostSuffix = ".accounts.google.com";
    internal const string AuthPathPrefix = "/accounts";

    public static bool IsGoogleHost(string? host)
    {
        if (string.IsNullOrWhiteSpace(host))
        {
            return false;
        }

        var h = host.Trim().ToLowerInvariant();
        foreach (var baseDomain in GoogleBaseDomains)
        {
            if (h == baseDomain || h.EndsWith("." + baseDomain, StringComparison.Ordinal))
            {
                return true;
            }
        }

        var parts = h.Split('.');
        if (parts.Length >= 2 && parts[^2] == "google" && parts[^1].Length == 2)
        {
            return true;
        }

        if (parts.Length >= 3 && parts[^3] == "google" && GoogleSecondLevelLabels.Contains(parts[^2]) && parts[^1].Length == 2)
        {
            return true;
        }

        return false;
    }

    public static bool IsAuthFlow(string? rawUrl)
    {
        if (!Uri.TryCreate(rawUrl, UriKind.Absolute, out var uri))
        {
            return false;
        }

        var host = uri.Host.ToLowerInvariant();
        if (IsGoogleHost(host))
        {
            foreach (var prefix in AuthHostPrefixes)
            {
                if (host.StartsWith(prefix, StringComparison.Ordinal))
                {
                    return true;
                }
            }
        }

        if (host.EndsWith(AuthHostSuffix, StringComparison.Ordinal))
        {
            return true;
        }

        foreach (var exactHost in AuthExactHosts)
        {
            if (host == exactHost)
            {
                return true;
            }
        }

        // Sign-in & cookie-sync redirects (e.g. www.google.de/accounts/SetSID)
        return IsGoogleHost(host)
            && uri.AbsolutePath.StartsWith(AuthPathPrefix, StringComparison.OrdinalIgnoreCase);
    }

    public static string? ExtractRedirectTarget(Uri uri)
    {
        if (!IsGoogleHost(uri.Host))
        {
            return null;
        }

        if (!string.Equals(uri.AbsolutePath, "/url", StringComparison.Ordinal))
        {
            return null;
        }

        var query = HttpUtility.ParseQueryString(uri.Query);
        var q = query["q"] ?? query["url"];
        return string.IsNullOrWhiteSpace(q) ? null : q;
    }

    public static string GetExternalBrowserTarget(string rawUrl)
    {
        if (Uri.TryCreate(rawUrl, UriKind.Absolute, out var parsed))
        {
            var target = ExtractRedirectTarget(parsed);
            if (!string.IsNullOrWhiteSpace(target))
            {
                return target;
            }
        }

        return rawUrl;
    }

    public static UrlCategory ClassifyUrl(string rawUrl, AppKind kind)
    {
        if (string.IsNullOrWhiteSpace(rawUrl))
        {
            return UrlCategory.External;
        }

        var lower = rawUrl.Trim().ToLowerInvariant();
        if (lower.StartsWith("mailto:", StringComparison.Ordinal))
        {
            return UrlCategory.Mailto;
        }

        if (lower.StartsWith("webcal:", StringComparison.Ordinal) || lower.StartsWith("webcals:", StringComparison.Ordinal))
        {
            return UrlCategory.Webcal;
        }

        if (!Uri.TryCreate(rawUrl, UriKind.Absolute, out var uri))
        {
            return UrlCategory.External;
        }

        if (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp)
        {
            return UrlCategory.External;
        }

        if (IsAuthFlow(rawUrl))
        {
            return UrlCategory.Auth;
        }

        var host = uri.Host.ToLowerInvariant();
        if (kind == AppKind.Mail && host == "mail.google.com")
        {
            return UrlCategory.InApp;
        }

        if (kind == AppKind.Calendar && host == "calendar.google.com")
        {
            return UrlCategory.InApp;
        }

        if (host == "contacts.google.com" || host == "tasks.google.com")
        {
            return UrlCategory.InApp;
        }

        return UrlCategory.External;
    }

    public static bool TryValidateExternalUrl(string rawUrl, out Uri? validUri)
    {
        validUri = null;
        if (Uri.TryCreate(rawUrl?.Trim(), UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp)
            && !string.IsNullOrWhiteSpace(uri.Host))
        {
            validUri = uri;
            return true;
        }

        return false;
    }
}
