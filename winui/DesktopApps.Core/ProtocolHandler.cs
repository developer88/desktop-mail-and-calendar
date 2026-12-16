using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Web;

namespace DesktopApps.Core;

public sealed record MailtoData(
    string To,
    string? Cc = null,
    string? Bcc = null,
    string? Subject = null,
    string? Body = null
);

public sealed record IcsEventData(
    string? Summary = null,
    string? Description = null,
    string? Location = null,
    string? Start = null,
    string? End = null
);

public static class ProtocolHandler
{
    public static MailtoData? ParseMailtoUrl(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var clean = raw.Trim().Trim('"');
        if (!clean.StartsWith("mailto:", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        var withoutPrefix = clean[7..];
        var qIdx = withoutPrefix.IndexOf('?');
        var toPart = qIdx >= 0 ? withoutPrefix[..qIdx] : withoutPrefix;
        var queryPart = qIdx >= 0 ? withoutPrefix[(qIdx + 1)..] : null;

        var to = Uri.UnescapeDataString(toPart);
        string? cc = null;
        string? bcc = null;
        string? subject = null;
        string? body = null;

        if (!string.IsNullOrEmpty(queryPart))
        {
            var parsed = HttpUtility.ParseQueryString(queryPart);
            foreach (string? key in parsed.AllKeys)
            {
                if (key is null) continue;
                var val = parsed[key];
                if (val is null) continue;

                switch (key.ToLowerInvariant())
                {
                    case "to":
                        to = string.IsNullOrEmpty(to) ? val : $"{to}, {val}";
                        break;
                    case "cc":
                        cc = val;
                        break;
                    case "bcc":
                        bcc = val;
                        break;
                    case "subject":
                        subject = val;
                        break;
                    case "body":
                        body = val;
                        break;
                }
            }
        }

        return new MailtoData(to, cc, bcc, subject, body);
    }

    public static string ToMailComposeUrl(MailtoData data)
    {
        var pairs = new List<string> { "view=cm", "fs=1", "tf=1" };
        if (!string.IsNullOrEmpty(data.To)) pairs.Add($"to={Uri.EscapeDataString(data.To)}");
        if (!string.IsNullOrEmpty(data.Subject)) pairs.Add($"su={Uri.EscapeDataString(data.Subject)}");
        if (!string.IsNullOrEmpty(data.Body)) pairs.Add($"body={Uri.EscapeDataString(data.Body)}");
        if (!string.IsNullOrEmpty(data.Cc)) pairs.Add($"cc={Uri.EscapeDataString(data.Cc)}");
        if (!string.IsNullOrEmpty(data.Bcc)) pairs.Add($"bcc={Uri.EscapeDataString(data.Bcc)}");
        return $"https://mail.google.com/mail/?{string.Join("&", pairs)}";
    }

    public static string ToCalendarSubscribeUrl(string feedUrl)
    {
        string httpUrl;
        if (feedUrl.StartsWith("webcals://", StringComparison.OrdinalIgnoreCase))
            httpUrl = "https://" + feedUrl[10..];
        else if (feedUrl.StartsWith("webcals:", StringComparison.OrdinalIgnoreCase))
            httpUrl = "https://" + feedUrl[8..];
        else if (feedUrl.StartsWith("webcal://", StringComparison.OrdinalIgnoreCase))
            httpUrl = "http://" + feedUrl[9..];
        else if (feedUrl.StartsWith("webcal:", StringComparison.OrdinalIgnoreCase))
            httpUrl = "http://" + feedUrl[7..];
        else
            httpUrl = feedUrl;

        return $"https://calendar.google.com/calendar/u/0/r/settings/addcalendar?cid={Uri.EscapeDataString(httpUrl)}";
    }

    public static string CalendarImportExportUrl() =>
        "https://calendar.google.com/calendar/u/0/r/settings/export";

    public static IcsEventData? ParseIcsContent(string ics)
    {
        if (string.IsNullOrWhiteSpace(ics)) return null;

        // Unfold RFC 5545 lines
        var unfolded = new List<string>();
        foreach (var rawLine in ics.Replace("\r\n", "\n").Split('\n'))
        {
            if ((rawLine.StartsWith(' ') || rawLine.StartsWith('\t')) && unfolded.Count > 0)
            {
                unfolded[^1] += rawLine[1..];
            }
            else
            {
                unfolded.Add(rawLine);
            }
        }

        int eventCount = 0;
        bool inEvent = false;
        string? summary = null, desc = null, loc = null, start = null, end = null;

        foreach (var line in unfolded)
        {
            if (line.Equals("BEGIN:VEVENT", StringComparison.OrdinalIgnoreCase))
            {
                eventCount++;
                if (eventCount > 1) return null;
                inEvent = true;
                continue;
            }
            if (line.Equals("END:VEVENT", StringComparison.OrdinalIgnoreCase))
            {
                inEvent = false;
                continue;
            }
            if (!inEvent) continue;

            var colon = line.IndexOf(':');
            if (colon <= 0) continue;
            var propPart = line[..colon];
            var val = UnescapeIcsText(line[(colon + 1)..]);
            var propName = propPart.Split(';')[0].ToUpperInvariant();

            switch (propName)
            {
                case "SUMMARY": summary = val; break;
                case "DESCRIPTION": desc = val; break;
                case "LOCATION": loc = val; break;
                case "DTSTART": start = val; break;
                case "DTEND": end = val; break;
            }
        }

        return eventCount == 1 ? new IcsEventData(summary, desc, loc, start, end) : null;
    }

    public static string ToCalendarEventUrl(IcsEventData ev)
    {
        var pairs = new List<string>();
        if (!string.IsNullOrEmpty(ev.Summary)) pairs.Add($"text={Uri.EscapeDataString(ev.Summary)}");
        if (!string.IsNullOrEmpty(ev.Start))
        {
            var endVal = !string.IsNullOrEmpty(ev.End) ? ev.End : ev.Start;
            pairs.Add($"dates={Uri.EscapeDataString($"{ev.Start}/{endVal}")}");
        }
        if (!string.IsNullOrEmpty(ev.Description)) pairs.Add($"details={Uri.EscapeDataString(ev.Description)}");
        if (!string.IsNullOrEmpty(ev.Location)) pairs.Add($"location={Uri.EscapeDataString(ev.Location)}");
        return $"https://calendar.google.com/calendar/u/0/r/eventedit?{string.Join("&", pairs)}";
    }

    private static string UnescapeIcsText(string s) =>
        s.Replace("\\n", "\n").Replace("\\N", "\n").Replace("\\,", ",").Replace("\\;", ";").Replace("\\\\", "\\");

    public static bool IsNewEventRequest(string[] args) =>
        Array.Exists(args, a => a.Trim().Trim('"').Equals("--new-event", StringComparison.OrdinalIgnoreCase));

    public static bool NeedsCalendarGridRedirectForNewEvent(string? currentUrl)
    {
        if (string.IsNullOrWhiteSpace(currentUrl)) return false;
        return currentUrl.Contains("/tasks", StringComparison.OrdinalIgnoreCase)
            || currentUrl.Contains("/eventedit", StringComparison.OrdinalIgnoreCase)
            || currentUrl.Contains("/settings", StringComparison.OrdinalIgnoreCase)
            || currentUrl.Contains("/trash", StringComparison.OrdinalIgnoreCase);
    }

    public static string? ResolveActivationUrl(string[] args, AppKind kind)
    {
        foreach (var rawArg in args)
        {
            if (string.IsNullOrWhiteSpace(rawArg)) continue;
            var trimmed = rawArg.Trim().Trim('"');

            if (kind == AppKind.Mail)
            {
                if (trimmed is "--compose" or "-c" or "--new-message")
                {
                    return "https://mail.google.com/mail/u/0/#inbox?compose=new";
                }
                if (trimmed.StartsWith("--url=", StringComparison.OrdinalIgnoreCase)
                    || trimmed.StartsWith("--nav=", StringComparison.OrdinalIgnoreCase))
                {
                    var u = trimmed[6..];
                    if (NavigationPolicy.ClassifyUrl(u, AppKind.Mail) == UrlCategory.InApp) return u;
                }
                var mailto = ParseMailtoUrl(trimmed);
                if (mailto is not null)
                {
                    return ToMailComposeUrl(mailto);
                }
            }
            else if (kind == AppKind.Calendar)
            {
                switch (trimmed.ToLowerInvariant())
                {
                    case "--today":
                    case "--day": return "https://calendar.google.com/calendar/u/0/r/day";
                    case "--5-days-week": return "https://calendar.google.com/calendar/u/0/r/customday";
                    case "--week": return "https://calendar.google.com/calendar/u/0/r/week";
                    case "--tasks": return "https://calendar.google.com/calendar/u/0/r/tasks";
                }

                if (trimmed.StartsWith("--url=", StringComparison.OrdinalIgnoreCase)
                    || trimmed.StartsWith("--nav=", StringComparison.OrdinalIgnoreCase))
                {
                    var u = trimmed[6..];
                    if (NavigationPolicy.ClassifyUrl(u, AppKind.Calendar) == UrlCategory.InApp) return u;
                }

                if (trimmed.StartsWith("webcal:", StringComparison.OrdinalIgnoreCase)
                    || trimmed.StartsWith("webcals:", StringComparison.OrdinalIgnoreCase))
                {
                    return ToCalendarSubscribeUrl(trimmed);
                }

                if (trimmed.EndsWith(".ics", StringComparison.OrdinalIgnoreCase) && File.Exists(trimmed))
                {
                    try
                    {
                        const long maxIcsFileBytes = 10 * 1024 * 1024;
                        if (new FileInfo(trimmed).Length > maxIcsFileBytes)
                        {
                            return CalendarImportExportUrl();
                        }

                        var icsText = File.ReadAllText(trimmed);
                        var single = ParseIcsContent(icsText);
                        return single is not null ? ToCalendarEventUrl(single) : CalendarImportExportUrl();
                    }
                    catch
                    {
                        return CalendarImportExportUrl();
                    }
                }
            }
        }

        return null;
    }
}
