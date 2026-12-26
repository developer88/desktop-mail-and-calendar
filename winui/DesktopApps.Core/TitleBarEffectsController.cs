using System;
using Microsoft.UI;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media;
using Windows.UI;

namespace DesktopApps.Core;

public sealed class TitleBarEffectsController
{
    private readonly DesktopAppConfig _config;
    private readonly SolidColorBrush _bgBrush;
    private readonly Action<Color> _onForegroundUpdate;

    public TitleBarEffectsController(
        DesktopAppConfig config,
        SolidColorBrush bgBrush,
        Action<Color> onForegroundUpdate)
    {
        _config = config;
        _bgBrush = bgBrush;
        _onForegroundUpdate = onForegroundUpdate;
    }

    public void ApplyColors(Color bgColor, bool animate = false)
    {
        if (animate)
        {
            FluentStyles.AnimateBrushColor(_bgBrush, bgColor);
        }
        else
        {
            _bgBrush.Color = bgColor;
        }

        _onForegroundUpdate(bgColor);
    }

    public Color GetFixedColor(bool isDark) => GetFixedColor(_config.Kind, isDark);

    public static Color GetFixedColor(AppKind kind, bool isDark)
    {
        if (isDark)
        {
            return Color.FromArgb(255, 0x1F, 0x1F, 0x1F);
        }

        return kind == AppKind.Calendar
            ? Color.FromArgb(255, 0xF8, 0xFA, 0xFD)
            : Color.FromArgb(255, 0xF6, 0xF8, 0xFC);
    }

    public Color GetDefaultColor()
    {
        var isDark = Application.Current.RequestedTheme == ApplicationTheme.Dark;
        return GetFixedColor(isDark);
    }

    public static bool TryParseCssRgb(string? css, out Color color)
    {
        color = Colors.White;
        if (string.IsNullOrWhiteSpace(css)) return false;
        var s = css.Trim();
        if (!s.StartsWith("rgb(", StringComparison.OrdinalIgnoreCase) && !s.StartsWith("rgba(", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        var start = s.IndexOf('(');
        var end = s.IndexOf(')');
        if (start < 0 || end <= start) return false;
        var parts = s[(start + 1)..end].Split(',');
        if (parts.Length < 3) return false;
        if (byte.TryParse(parts[0].Trim(), out var r)
            && byte.TryParse(parts[1].Trim(), out var g)
            && byte.TryParse(parts[2].Trim(), out var b))
        {
            if (parts.Length >= 4 && double.TryParse(parts[3].Trim(), System.Globalization.CultureInfo.InvariantCulture, out var a) && a <= 0.05)
            {
                return false;
            }
            color = Color.FromArgb(255, r, g, b);
            return true;
        }
        return false;
    }
}
