using System;
using Microsoft.UI;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Animation;
using Microsoft.UI.Xaml.Shapes;
using Windows.UI;

namespace DesktopApps.Core;

internal sealed class TitleBarEffectsController
{
    private readonly DesktopAppConfig _config;
    private readonly Grid _titleBarGrid;
    private readonly Grid _effectsHost;
    private readonly SolidColorBrush _bgBrush;
    private readonly Action<Color> _onForegroundUpdate;

    private readonly Rectangle _shimmerBand = new()
    {
        Width = 2800,
        HorizontalAlignment = HorizontalAlignment.Left,
        VerticalAlignment = VerticalAlignment.Stretch,
        IsHitTestVisible = false,
        Visibility = Visibility.Collapsed,
    };
    private readonly TranslateTransform _shimmerTransform = new();
    private Storyboard? _shimmerStoryboard;
    private Storyboard? _splashStoryboard;

    public TitleBarEffectsController(
        DesktopAppConfig config,
        Grid titleBarGrid,
        Grid effectsHost,
        SolidColorBrush bgBrush,
        Action<Color> onForegroundUpdate)
    {
        _config = config;
        _titleBarGrid = titleBarGrid;
        _effectsHost = effectsHost;
        _bgBrush = bgBrush;
        _onForegroundUpdate = onForegroundUpdate;
    }

    public void Configure()
    {
        var gradient = new LinearGradientBrush
        {
            MappingMode = BrushMappingMode.RelativeToBoundingBox,
            SpreadMethod = GradientSpreadMethod.Pad,
            StartPoint = new Windows.Foundation.Point(0, 0),
            EndPoint = new Windows.Foundation.Point(1, 0),
        };
        for (var k = 0; k < 3; k++)
        {
            var b = k / 3.0;
            gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(14, 0xEA, 0x58, 0x0C), Offset = b + 0.0 / 3.0 });
            gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(32, 0xF9, 0x73, 0x16), Offset = b + 0.2 / 3.0 });
            gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(28, 0xEC, 0x48, 0x99), Offset = b + 0.4 / 3.0 });
            gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(34, 0x63, 0x66, 0xF1), Offset = b + 0.6 / 3.0 });
            gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(28, 0x0E, 0xA5, 0xE9), Offset = b + 0.8 / 3.0 });
        }
        gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(14, 0xEA, 0x58, 0x0C), Offset = 1.0 });

        _shimmerBand.Fill = gradient;
        _shimmerBand.RenderTransform = _shimmerTransform;
        _effectsHost.Children.Add(_shimmerBand);
        _titleBarGrid.SizeChanged += (_, e) =>
        {
            _effectsHost.Clip = new RectangleGeometry
            {
                Rect = new Windows.Foundation.Rect(0, 0, e.NewSize.Width, e.NewSize.Height)
            };
        };
    }

    public void SetLoading(bool loading)
    {
        if (_config.Kind != AppKind.Mail || !string.IsNullOrWhiteSpace(DesktopAppConfig.DataDirectoryOverride))
        {
            _shimmerBand.Visibility = Visibility.Collapsed;
            return;
        }

        if (loading)
        {
            if (_shimmerBand.Visibility == Visibility.Visible && _shimmerStoryboard is not null)
            {
                return;
            }
            _shimmerBand.Visibility = Visibility.Visible;
            _shimmerStoryboard?.Stop();
            var anim = new DoubleAnimation
            {
                From = 0,
                To = -1400,
                Duration = new Duration(TimeSpan.FromMilliseconds(2200)),
                AutoReverse = true,
                EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut },
                RepeatBehavior = RepeatBehavior.Forever,
            };
            var sb = new Storyboard();
            Storyboard.SetTarget(anim, _shimmerTransform);
            Storyboard.SetTargetProperty(anim, "X");
            sb.Children.Add(anim);
            _shimmerStoryboard = sb;
            sb.Begin();
        }
        else
        {
            _shimmerStoryboard?.Stop();
            _shimmerStoryboard = null;
            _shimmerBand.Visibility = Visibility.Collapsed;
            _shimmerTransform.X = 0;
        }
    }

    public void StopAll()
    {
        SetLoading(false);
        StopSplashWave();
    }

    public void StopSplashWave()
    {
        _splashStoryboard?.Stop();
        _splashStoryboard = null;
        for (var i = _effectsHost.Children.Count - 1; i >= 0; i--)
        {
            if (_effectsHost.Children[i] is Ellipse)
            {
                _effectsHost.Children.RemoveAt(i);
            }
        }
    }

    public void PlaySplashWave(Color targetColor)
    {
        if (!string.IsNullOrWhiteSpace(DesktopAppConfig.DataDirectoryOverride) || _titleBarGrid.ActualWidth <= 0)
        {
            SetLoading(false);
            ApplyColors(targetColor, animate: false);
            return;
        }

        StopSplashWave();
        _onForegroundUpdate(targetColor);

        const double dotSize = 18.0;
        var maxScale = Math.Max(40.0, (_titleBarGrid.ActualWidth / dotSize) * 1.15);

        var fillScale = new ScaleTransform { ScaleX = 0, ScaleY = 0 };
        var fillEllipse = new Ellipse
        {
            Width = dotSize,
            Height = dotSize,
            Fill = new SolidColorBrush(targetColor),
            HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center,
            RenderTransformOrigin = new Windows.Foundation.Point(0.5, 0.5),
            RenderTransform = fillScale,
            IsHitTestVisible = false,
        };

        var waveScale = new ScaleTransform { ScaleX = 0, ScaleY = 0 };
        var waveRing = new Ellipse
        {
            Width = dotSize,
            Height = dotSize,
            Stroke = new SolidColorBrush(Color.FromArgb(128, 255, 255, 255)),
            StrokeThickness = 1.5,
            Opacity = 0.85,
            HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center,
            RenderTransformOrigin = new Windows.Foundation.Point(0.5, 0.5),
            RenderTransform = waveScale,
            IsHitTestVisible = false,
        };

        _effectsHost.Children.Add(fillEllipse);
        _effectsHost.Children.Add(waveRing);

        var sb = new Storyboard();
        var easeFill = new CubicEase { EasingMode = EasingMode.EaseOut };
        var easeWave = new CubicEase { EasingMode = EasingMode.EaseOut };

        var fillX = new DoubleAnimation { From = 0, To = maxScale, Duration = new Duration(TimeSpan.FromMilliseconds(750)), EasingFunction = easeFill };
        var fillY = new DoubleAnimation { From = 0, To = maxScale, Duration = new Duration(TimeSpan.FromMilliseconds(750)), EasingFunction = easeFill };
        var waveX = new DoubleAnimation { From = 0, To = maxScale, Duration = new Duration(TimeSpan.FromMilliseconds(900)), EasingFunction = easeWave };
        var waveY = new DoubleAnimation { From = 0, To = maxScale, Duration = new Duration(TimeSpan.FromMilliseconds(900)), EasingFunction = easeWave };
        var waveOp = new DoubleAnimation { From = 0.85, To = 0.0, Duration = new Duration(TimeSpan.FromMilliseconds(900)), EasingFunction = easeWave };

        Storyboard.SetTarget(fillX, fillScale);
        Storyboard.SetTargetProperty(fillX, "ScaleX");
        Storyboard.SetTarget(fillY, fillScale);
        Storyboard.SetTargetProperty(fillY, "ScaleY");
        Storyboard.SetTarget(waveX, waveScale);
        Storyboard.SetTargetProperty(waveX, "ScaleX");
        Storyboard.SetTarget(waveY, waveScale);
        Storyboard.SetTargetProperty(waveY, "ScaleY");
        Storyboard.SetTarget(waveOp, waveRing);
        Storyboard.SetTargetProperty(waveOp, "Opacity");

        sb.Children.Add(fillX);
        sb.Children.Add(fillY);
        sb.Children.Add(waveX);
        sb.Children.Add(waveY);
        sb.Children.Add(waveOp);

        sb.Completed += (_, _) =>
        {
            if (_splashStoryboard != sb) return;
            _splashStoryboard = null;
            SetLoading(false);
            ApplyColors(targetColor, animate: false);
            _effectsHost.Children.Remove(fillEllipse);
            _effectsHost.Children.Remove(waveRing);
        };

        _splashStoryboard = sb;
        sb.Begin();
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

    public Color GetDefaultColor()
    {
        var isDark = Application.Current.RequestedTheme == ApplicationTheme.Dark;
        return _config.Kind == AppKind.Calendar
            ? (isDark ? Color.FromArgb(255, 0x1F, 0x1F, 0x1F) : Color.FromArgb(255, 0xF8, 0xFA, 0xFD))
            : (isDark ? Color.FromArgb(255, 0x1F, 0x1F, 0x1F) : Colors.White);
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
