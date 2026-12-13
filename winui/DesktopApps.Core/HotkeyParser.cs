using System;
using System.Collections.Generic;

namespace DesktopApps.Core;

public sealed record ParsedHotkey(uint Modifiers, uint Vk, string Canonical);

public static class HotkeyParser
{
    public const string DefaultMailHotkey = "Win+Alt+M";
    public const string DefaultCalendarHotkey = "Win+Alt+C";
    public const string DefaultCalendarTasksHotkey = "Win+Alt+T";

    public static string DefaultForApp(AppKind kind) =>
        kind == AppKind.Calendar ? DefaultCalendarHotkey : DefaultMailHotkey;

    public static bool TryParse(string? input, out ParsedHotkey? result, out string error)
    {
        result = null;
        error = string.Empty;

        var trimmed = (input ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            error = "Shortcut cannot be empty.";
            return false;
        }

        uint modifiers = 0;
        (uint Vk, string Label)? primary = null;

        foreach (var rawPart in trimmed.Split('+'))
        {
            var part = rawPart.Trim();
            if (string.IsNullOrEmpty(part))
            {
                error = $"Invalid shortcut syntax: '{trimmed}'.";
                return false;
            }

            var lower = part.ToLowerInvariant();
            switch (lower)
            {
                case "win":
                case "windows":
                case "meta":
                case "super":
                case "cmd":
                    modifiers |= Win32InteropHelper.MOD_WIN;
                    break;
                case "ctrl":
                case "control":
                    modifiers |= Win32InteropHelper.MOD_CONTROL;
                    break;
                case "alt":
                case "option":
                    modifiers |= Win32InteropHelper.MOD_ALT;
                    break;
                case "shift":
                    modifiers |= Win32InteropHelper.MOD_SHIFT;
                    break;
                default:
                    if (primary.HasValue)
                    {
                        error = "Shortcut can only contain one primary key.";
                        return false;
                    }
                    var named = ParseNamedKey(lower);
                    if (!named.HasValue)
                    {
                        error = $"Unsupported key '{part}' in shortcut.";
                        return false;
                    }
                    primary = named;
                    break;
            }
        }

        if (modifiers == 0)
        {
            error = "Shortcut must include at least one modifier key (Win, Ctrl, Alt, or Shift).";
            return false;
        }

        if (!primary.HasValue)
        {
            error = "Shortcut must include a primary key (e.g. M, C, F1).";
            return false;
        }

        var parts = new List<string>(5);
        if ((modifiers & Win32InteropHelper.MOD_WIN) != 0) parts.Add("Win");
        if ((modifiers & Win32InteropHelper.MOD_CONTROL) != 0) parts.Add("Ctrl");
        if ((modifiers & Win32InteropHelper.MOD_ALT) != 0) parts.Add("Alt");
        if ((modifiers & Win32InteropHelper.MOD_SHIFT) != 0) parts.Add("Shift");
        parts.Add(primary.Value.Label);

        result = new ParsedHotkey(modifiers, primary.Value.Vk, string.Join("+", parts));
        return true;
    }

    private static (uint Vk, string Label)? ParseNamedKey(string lower)
    {
        if (lower.Length == 1)
        {
            var ch = lower[0];
            if (ch is >= 'a' and <= 'z')
            {
                var upper = char.ToUpperInvariant(ch);
                return ((uint)upper, upper.ToString());
            }
            if (ch is >= '0' and <= '9')
            {
                return ((uint)ch, ch.ToString());
            }
        }

        if (lower.StartsWith('f') && uint.TryParse(lower[1..], out var fNum) && fNum is >= 1 and <= 24)
        {
            return (0x70 + (fNum - 1), $"F{fNum}");
        }

        return lower switch
        {
            "space" => (0x20, "Space"),
            "enter" or "return" => (0x0D, "Enter"),
            "tab" => (0x09, "Tab"),
            "esc" or "escape" => (0x1B, "Escape"),
            "backspace" => (0x08, "Backspace"),
            "delete" or "del" => (0x2E, "Delete"),
            "insert" or "ins" => (0x2D, "Insert"),
            "home" => (0x24, "Home"),
            "end" => (0x23, "End"),
            "pageup" or "pgup" => (0x21, "PageUp"),
            "pagedown" or "pgdn" => (0x22, "PageDown"),
            "up" or "arrowup" => (0x26, "Up"),
            "down" or "arrowdown" => (0x28, "Down"),
            "left" or "arrowleft" => (0x25, "Left"),
            "right" or "arrowright" => (0x27, "Right"),
            _ => null,
        };
    }

    public static string? CalendarViewTargetUrl(string? currentUrl, bool tasksView)
    {
        var accountPrefix = "u/0";
        var onCalendarHost = false;
        var onTasksPath = false;

        if (!string.IsNullOrWhiteSpace(currentUrl) && Uri.TryCreate(currentUrl, UriKind.Absolute, out var uri))
        {
            if (NavigationPolicy.IsAuthFlow(currentUrl))
            {
                return null;
            }
            var host = uri.Host.ToLowerInvariant();
            if (host == "calendar.google.com" || host.StartsWith("calendar.google.", StringComparison.Ordinal))
            {
                onCalendarHost = true;
                var pathLower = uri.AbsolutePath.ToLowerInvariant();
                onTasksPath = pathLower.Contains("/r/tasks", StringComparison.Ordinal);
                var segs = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
                if (segs.Length >= 3 && segs[0] == "calendar" && segs[1] == "u" && uint.TryParse(segs[2], out var idx))
                {
                    accountPrefix = $"u/{idx}";
                }
            }
        }

        if (onCalendarHost && onTasksPath == tasksView)
        {
            return null;
        }

        var suffix = tasksView ? "r/tasks" : "r";
        return $"https://calendar.google.com/calendar/{accountPrefix}/{suffix}";
    }
}
