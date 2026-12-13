using System;
using Microsoft.UI;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Animation;
using Windows.UI;

namespace DesktopApps.Core;

public static class FluentStyles
{
    public static readonly Color Win11Blue = Color.FromArgb(255, 0x00, 0x78, 0xD4);
    public static readonly Color Win11BlueHover = Color.FromArgb(255, 0x00, 0x6C, 0xBE);
    public static readonly Color Win11BluePressed = Color.FromArgb(255, 0x00, 0x5A, 0x9E);

    public static readonly Color DangerRed = Color.FromArgb(255, 0xB3, 0x26, 0x1E);

    /// <summary>
    /// Creates a real animated WinUI 3 ToggleSwitch styled with crisp #0078D4 Fluent accent states
    /// (hover highlight, sliding/stretching pill knob animation, press feedback, and keyboard accessibility).
    /// </summary>
    public static ToggleSwitch CreateToggleSwitch(bool initialOn, bool isDark, Action<bool> onToggled)
    {
        var ts = new ToggleSwitch
        {
            IsOn = initialOn,
            OnContent = null,
            OffContent = null,
            MinWidth = 0,
            Width = 44,
            Margin = new Thickness(0, -4, -4, -4),
        };

        var blue = new SolidColorBrush(Win11Blue);
        var blueHover = new SolidColorBrush(Win11BlueHover);
        var bluePressed = new SolidColorBrush(Win11BluePressed);
        var white = new SolidColorBrush(Colors.White);

        ts.Resources["ToggleSwitchFillOn"] = blue;
        ts.Resources["ToggleSwitchFillOnPointerOver"] = blueHover;
        ts.Resources["ToggleSwitchFillOnPressed"] = bluePressed;
        ts.Resources["ToggleSwitchStrokeOn"] = blue;
        ts.Resources["ToggleSwitchStrokeOnPointerOver"] = blueHover;
        ts.Resources["ToggleSwitchStrokeOnPressed"] = bluePressed;
        ts.Resources["ToggleSwitchKnobFillOn"] = white;
        ts.Resources["ToggleSwitchKnobFillOnPointerOver"] = white;
        ts.Resources["ToggleSwitchKnobFillOnPressed"] = white;

        var offHover = new SolidColorBrush(isDark ? Color.FromArgb(22, 255, 255, 255) : Color.FromArgb(16, 0, 0, 0));
        var offPressed = new SolidColorBrush(isDark ? Color.FromArgb(36, 255, 255, 255) : Color.FromArgb(28, 0, 0, 0));
        ts.Resources["ToggleSwitchFillOffPointerOver"] = offHover;
        ts.Resources["ToggleSwitchFillOffPressed"] = offPressed;

        ts.Toggled += (_, _) => onToggled(ts.IsOn);
        return ts;
    }

    /// <summary>
    /// Applies complete PointerOver / Pressed / Disabled Fluent visual state brushes to a WinUI 3 Button.
    /// </summary>
    public static void ApplyButtonStateBrushes(
        Button btn,
        Color bgNormal,
        Color bgHover,
        Color bgPressed,
        Color fgNormal,
        Color fgHover,
        Color borderNormal,
        Color borderHover)
    {
        var bgN = new SolidColorBrush(bgNormal);
        var bgH = new SolidColorBrush(bgHover);
        var bgP = new SolidColorBrush(bgPressed);
        var fgN = new SolidColorBrush(fgNormal);
        var fgH = new SolidColorBrush(fgHover);
        var bdN = new SolidColorBrush(borderNormal);
        var bdH = new SolidColorBrush(borderHover);

        btn.Background = bgN;
        btn.Foreground = fgN;
        btn.BorderBrush = bdN;

        btn.Resources["ButtonBackground"] = bgN;
        btn.Resources["ButtonBackgroundPointerOver"] = bgH;
        btn.Resources["ButtonBackgroundPressed"] = bgP;
        btn.Resources["ButtonForeground"] = fgN;
        btn.Resources["ButtonForegroundPointerOver"] = fgH;
        btn.Resources["ButtonForegroundPressed"] = fgH;
        btn.Resources["ButtonBorderBrush"] = bdN;
        btn.Resources["ButtonBorderBrushPointerOver"] = bdH;
        btn.Resources["ButtonBorderBrushPressed"] = bdH;
    }

    /// <summary>
    /// Windows 11 ControlElevationBorderBrush: subtle top/bottom bevel for tactile Fluent 2 buttons.
    /// </summary>
    public static Brush CreateControlElevationBrush(bool isDark)
    {
        var top = isDark ? Color.FromArgb(24, 255, 255, 255) : Color.FromArgb(18, 0, 0, 0);
        var bottom = isDark ? Color.FromArgb(14, 255, 255, 255) : Color.FromArgb(42, 0, 0, 0);
        return new LinearGradientBrush
        {
            StartPoint = new Windows.Foundation.Point(0, 0),
            EndPoint = new Windows.Foundation.Point(0, 1),
            GradientStops =
            {
                new GradientStop { Color = top, Offset = 0.0 },
                new GradientStop { Color = top, Offset = 0.85 },
                new GradientStop { Color = bottom, Offset = 1.0 },
            }
        };
    }

    /// <summary>
    /// Windows 11 AccentControlElevationBorderBrush: crisp hairline rim + subtle bottom bevel on colored accent buttons.
    /// </summary>
    public static Brush CreateAccentElevationBrush()
    {
        return new LinearGradientBrush
        {
            StartPoint = new Windows.Foundation.Point(0, 0),
            EndPoint = new Windows.Foundation.Point(0, 1),
            GradientStops =
            {
                new GradientStop { Color = Color.FromArgb(18, 0, 0, 0), Offset = 0.0 },
                new GradientStop { Color = Color.FromArgb(22, 0, 0, 0), Offset = 0.90 },
                new GradientStop { Color = Color.FromArgb(48, 0, 0, 0), Offset = 1.0 },
            }
        };
    }

    /// <summary>
    /// Creates an optically vertically centered TextBlock label for buttons (compensating for Segoe UI Variable ascender/descender metrics).
    /// Leaves FontSize/FontWeight/Foreground unset by default so the parent Button's visual state brushes and typography inherit cleanly.
    /// </summary>
    public static TextBlock CreateButtonLabel(string text, double bottomOffset = 1.5)
    {
        return new TextBlock
        {
            Text = text,
            VerticalAlignment = VerticalAlignment.Center,
            TextAlignment = TextAlignment.Center,
            Margin = new Thickness(0, 0, 0, bottomOffset),
        };
    }

    /// <summary>
    /// Updates the text of a button created by FluentStyles while preserving its optical vertical alignment.
    /// </summary>
    public static void SetButtonText(Button btn, string text)
    {
        if (btn.Content is TextBlock tb)
        {
            tb.Text = text;
        }
        else
        {
            btn.Content = CreateButtonLabel(text);
        }
    }

    public static Button CreateStandardButton(string text, bool isDark, Color fgPrimary, double minWidth = 0)
    {
        var btn = new Button
        {
            Content = CreateButtonLabel(text),
            MinWidth = minWidth,
            Height = 32,
            Padding = new Thickness(14, 0, 14, 0),
            FontSize = 13,
            FontWeight = Microsoft.UI.Text.FontWeights.Normal,
            CornerRadius = new CornerRadius(6),
            BorderThickness = new Thickness(1),
            BackgroundSizing = BackgroundSizing.InnerBorderEdge,
            HorizontalContentAlignment = HorizontalAlignment.Center,
            VerticalContentAlignment = VerticalAlignment.Center,
        };

        if (isDark)
        {
            ApplyButtonStateBrushes(
                btn,
                bgNormal: Color.FromArgb(255, 0x34, 0x34, 0x34),
                bgHover: Color.FromArgb(255, 0x3E, 0x3E, 0x3E),
                bgPressed: Color.FromArgb(255, 0x2B, 0x2B, 0x2B),
                fgNormal: fgPrimary,
                fgHover: Colors.White,
                borderNormal: Color.FromArgb(24, 255, 255, 255),
                borderHover: Color.FromArgb(36, 255, 255, 255));
        }
        else
        {
            ApplyButtonStateBrushes(
                btn,
                bgNormal: Colors.White,
                bgHover: Color.FromArgb(255, 0xF9, 0xF9, 0xF9),
                bgPressed: Color.FromArgb(255, 0xF3, 0xF3, 0xF3),
                fgNormal: fgPrimary,
                fgHover: Color.FromArgb(255, 0x1A, 0x1A, 0x1A),
                borderNormal: Color.FromArgb(18, 0, 0, 0),
                borderHover: Color.FromArgb(32, 0, 0, 0));
        }

        var elev = CreateControlElevationBrush(isDark);
        btn.BorderBrush = elev;
        btn.Resources["ButtonBorderBrush"] = elev;
        btn.Resources["ButtonBorderBrushPointerOver"] = elev;
        return btn;
    }

    public static Button CreateDangerOutlineButton(string text, bool isDark)
    {
        var btn = new Button
        {
            Content = CreateButtonLabel(text),
            Height = 32,
            Padding = new Thickness(14, 0, 14, 0),
            FontSize = 13,
            FontWeight = Microsoft.UI.Text.FontWeights.Normal,
            CornerRadius = new CornerRadius(6),
            BorderThickness = new Thickness(1),
            BackgroundSizing = BackgroundSizing.InnerBorderEdge,
            HorizontalContentAlignment = HorizontalAlignment.Center,
            VerticalContentAlignment = VerticalAlignment.Center,
        };

        var red = isDark ? Color.FromArgb(255, 0xF8, 0x71, 0x71) : DangerRed;
        ApplyButtonStateBrushes(
            btn,
            bgNormal: isDark ? Color.FromArgb(255, 0x34, 0x34, 0x34) : Colors.White,
            bgHover: isDark ? Color.FromArgb(255, 0x3E, 0x3E, 0x3E) : Color.FromArgb(255, 0xF9, 0xF9, 0xF9),
            bgPressed: isDark ? Color.FromArgb(255, 0x2B, 0x2B, 0x2B) : Color.FromArgb(255, 0xF3, 0xF3, 0xF3),
            fgNormal: red,
            fgHover: red,
            borderNormal: isDark ? Color.FromArgb(24, 255, 255, 255) : Color.FromArgb(18, 0, 0, 0),
            borderHover: isDark ? Color.FromArgb(36, 255, 255, 255) : Color.FromArgb(32, 0, 0, 0));

        var elev = CreateControlElevationBrush(isDark);
        btn.BorderBrush = elev;
        btn.Resources["ButtonBorderBrush"] = elev;
        btn.Resources["ButtonBorderBrushPointerOver"] = elev;
        return btn;
    }

    public static Button CreateAccentButton(object content, Color accent, Color accentHover, Color accentPressed, double height = 34, double cornerRadius = 6)
    {
        var resolvedContent = content is string text
            ? CreateButtonLabel(text)
            : content;

        var btn = new Button
        {
            Content = resolvedContent,
            Height = height,
            Padding = new Thickness(18, 0, 18, 0),
            FontSize = 13.5,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
            CornerRadius = new CornerRadius(cornerRadius),
            BorderThickness = new Thickness(1),
            BackgroundSizing = BackgroundSizing.InnerBorderEdge,
            HorizontalContentAlignment = HorizontalAlignment.Center,
            VerticalContentAlignment = VerticalAlignment.Center,
        };

        ApplyButtonStateBrushes(
            btn,
            bgNormal: accent,
            bgHover: accentHover,
            bgPressed: accentPressed,
            fgNormal: Colors.White,
            fgHover: Colors.White,
            borderNormal: Colors.Transparent,
            borderHover: Colors.Transparent);

        var elev = CreateAccentElevationBrush();
        btn.BorderBrush = elev;
        btn.Resources["ButtonBorderBrush"] = elev;
        btn.Resources["ButtonBorderBrushPointerOver"] = elev;
        return btn;
    }

    /// <summary>
    /// Shared icon + text accent button ensuring consistent vertical alignment across all surfaces.
    /// </summary>
    public static Button CreateIconTextButton(
        string iconName,
        string text,
        Color accent,
        Color accentHover,
        Color accentPressed,
        double iconSize = 13,
        double height = 34,
        double cornerRadius = 6)
    {
        var icon = BrandAssets.CreateSvgIcon(iconName, Colors.White, iconSize);
        icon.VerticalAlignment = VerticalAlignment.Center;

        var label = CreateButtonLabel(text);

        var row = new StackPanel
        {
            Orientation = Orientation.Horizontal,
            Spacing = 7,
            VerticalAlignment = VerticalAlignment.Center,
            HorizontalAlignment = HorizontalAlignment.Center,
        };
        row.Children.Add(icon);
        row.Children.Add(label);

        return CreateAccentButton(row, accent, accentHover, accentPressed, height, cornerRadius);
    }

    /// <summary>
    /// Shared status pill badge (e.g. "• Active") with optical vertical alignment between dot and cap-height text.
    /// </summary>
    public static Border CreateStatusPill(string text, Color accentColor)
    {
        var dot = new Microsoft.UI.Xaml.Shapes.Ellipse
        {
            Width = 6,
            Height = 6,
            Fill = new SolidColorBrush(accentColor),
            VerticalAlignment = VerticalAlignment.Center,
            Margin = new Thickness(0, 1.5, 0, 0),
        };
        var label = new TextBlock
        {
            Text = text,
            FontSize = 11,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
            Foreground = new SolidColorBrush(accentColor),
            VerticalAlignment = VerticalAlignment.Center,
            Margin = new Thickness(0, 0, 0, 1),
        };
        var row = new StackPanel
        {
            Orientation = Orientation.Horizontal,
            Spacing = 5,
            VerticalAlignment = VerticalAlignment.Center,
        };
        row.Children.Add(dot);
        row.Children.Add(label);

        return new Border
        {
            CornerRadius = new CornerRadius(10),
            Padding = new Thickness(8, 2, 8, 2),
            VerticalAlignment = VerticalAlignment.Center,
            Background = new SolidColorBrush(Color.FromArgb(16, accentColor.R, accentColor.G, accentColor.B)),
            BorderBrush = new SolidColorBrush(Color.FromArgb(44, accentColor.R, accentColor.G, accentColor.B)),
            BorderThickness = new Thickness(1),
            Child = row,
        };
    }

    public static Style CreateCleanFlyoutPresenterStyle(bool isDark)
    {
        var style = new Style(typeof(FlyoutPresenter));
        style.Setters.Add(new Setter(Control.PaddingProperty, new Thickness(5)));
        style.Setters.Add(new Setter(Control.CornerRadiusProperty, new CornerRadius(10)));
        style.Setters.Add(new Setter(FrameworkElement.MinWidthProperty, 224.0));
        style.Setters.Add(new Setter(Control.BackgroundProperty, new SolidColorBrush(
            isDark ? Color.FromArgb(255, 0x20, 0x21, 0x24) : Colors.White)));
        style.Setters.Add(new Setter(Control.BorderBrushProperty, new SolidColorBrush(
            isDark ? Color.FromArgb(32, 255, 255, 255) : Color.FromArgb(26, 0, 0, 0))));
        style.Setters.Add(new Setter(Control.BorderThicknessProperty, new Thickness(1)));
        return style;
    }

    /// <summary>
    /// Runs a smooth 140ms Windows 11 entrance fade + vertical slide settle on a UIElement.
    /// </summary>
    public static void PlayEntranceTransition(UIElement element, double fromOffsetY = 8)
    {
        if (!string.IsNullOrWhiteSpace(DesktopAppConfig.DataDirectoryOverride))
        {
            element.Opacity = 1.0;
            return; // Disable animations during deterministic screenshot capture
        }

        var trans = new TranslateTransform { Y = fromOffsetY };
        element.RenderTransform = trans;
        element.Opacity = 0.0;

        var sb = new Storyboard();
        var ease = new CubicEase { EasingMode = EasingMode.EaseOut };

        var fade = new DoubleAnimation
        {
            From = 0.0,
            To = 1.0,
            Duration = new Duration(TimeSpan.FromMilliseconds(140)),
            EasingFunction = ease,
        };
        Storyboard.SetTarget(fade, element);
        Storyboard.SetTargetProperty(fade, "Opacity");

        var slide = new DoubleAnimation
        {
            From = fromOffsetY,
            To = 0.0,
            Duration = new Duration(TimeSpan.FromMilliseconds(160)),
            EasingFunction = ease,
        };
        Storyboard.SetTarget(slide, trans);
        Storyboard.SetTargetProperty(slide, "Y");

        sb.Children.Add(fade);
        sb.Children.Add(slide);
        sb.Begin();
    }

    /// <summary>
    /// Smoothly animates a SolidColorBrush from its current color to targetColor over 260ms.
    /// </summary>
    public static void AnimateBrushColor(SolidColorBrush brush, Color targetColor)
    {
        if (!string.IsNullOrWhiteSpace(DesktopAppConfig.DataDirectoryOverride))
        {
            brush.Color = targetColor;
            return;
        }

        var anim = new ColorAnimation
        {
            From = brush.Color,
            To = targetColor,
            Duration = new Duration(TimeSpan.FromMilliseconds(260)),
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
        };
        var sb = new Storyboard();
        Storyboard.SetTarget(anim, brush);
        Storyboard.SetTargetProperty(anim, "Color");
        sb.Children.Add(anim);
        sb.Begin();
    }
}
