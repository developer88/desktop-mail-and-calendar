using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Markup;
using Microsoft.UI.Xaml.Media.Imaging;

namespace DesktopApps.Core;

public static class BrandAssets
{
    // Exact Ko-fi "Buy me a coffee" badge PNG from shared/scripts/svg-icons.js
    private const string KofiBadgeBase64 =
        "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";

    public static int? DeterministicDayOverride { get; set; }

    public static int EffectiveCalendarDay => DeterministicDayOverride ?? DateTime.Now.Day;

    public static string EnsureAppLogoPng(DesktopAppConfig config, int size = 128)
    {
        Directory.CreateDirectory(config.DataDirectory);
        var day = EffectiveCalendarDay;
        var filename = config.Kind == AppKind.Calendar
            ? $"calendar_logo_{day}_{size}.png"
            : $"mail_logo_{size}.png";
        var path = Path.Combine(config.DataDirectory, filename);
        var appPngPath = Path.Combine(config.DataDirectory, "app.png");

        using var bmp = config.Kind == AppKind.Calendar
            ? RenderCalendarLogoBitmap(size, day)
            : RenderMailLogoBitmap(size);

        bmp.Save(path, ImageFormat.Png);
        if (!File.Exists(appPngPath) || config.Kind == AppKind.Mail)
        {
            try { bmp.Save(appPngPath, ImageFormat.Png); } catch { }
        }
        else if (config.Kind == AppKind.Calendar && !File.Exists(appPngPath))
        {
            using var staticCal = RenderCalendarLogoBitmap(128, 31);
            try { staticCal.Save(appPngPath, ImageFormat.Png); } catch { }
        }

        return path;
    }

    public static string EnsureAppIcoPath(DesktopAppConfig config)
    {
        var bundled = Path.Combine(AppContext.BaseDirectory, "app.ico");
        if (File.Exists(bundled))
        {
            return bundled;
        }

        Directory.CreateDirectory(config.DataDirectory);
        var icoPath = Path.Combine(config.DataDirectory, config.Kind == AppKind.Calendar ? "calendar_app.ico" : "mail_app.ico");
        if (File.Exists(icoPath))
        {
            return icoPath;
        }

        const int size = 64;
        using var bmp = config.Kind == AppKind.Calendar
            ? RenderCalendarLogoBitmap(size, EffectiveCalendarDay)
            : RenderMailLogoBitmap(size);
        using var pngStream = new MemoryStream();
        bmp.Save(pngStream, ImageFormat.Png);
        var pngBytes = pngStream.ToArray();

        using var fs = File.Create(icoPath);
        using var bw = new BinaryWriter(fs);
        bw.Write((ushort)0); // reserved
        bw.Write((ushort)1); // ICO type
        bw.Write((ushort)1); // 1 image
        bw.Write((byte)size);
        bw.Write((byte)size);
        bw.Write((byte)0); // palette
        bw.Write((byte)0); // reserved
        bw.Write((ushort)1); // color planes
        bw.Write((ushort)32); // bpp
        bw.Write((uint)pngBytes.Length);
        bw.Write((uint)22); // offset
        bw.Write(pngBytes);
        return icoPath;
    }

    public static string EnsureKofiBadgePng(DesktopAppConfig config)
    {
        Directory.CreateDirectory(config.DataDirectory);
        var path = Path.Combine(config.DataDirectory, "kofi_badge.png");
        if (!File.Exists(path))
        {
            var bytes = Convert.FromBase64String(KofiBadgeBase64);
            File.WriteAllBytes(path, bytes);
        }
        return path;
    }

    public static Microsoft.UI.Xaml.Controls.Image CreateBrandLogoImage(DesktopAppConfig config, double dipSize)
    {
        var path = EnsureAppLogoPng(config, 128);
        return new Microsoft.UI.Xaml.Controls.Image
        {
            Width = dipSize,
            Height = dipSize,
            Source = new BitmapImage(new Uri(path)),
        };
    }

    public static Bitmap RenderMailLogoBitmap(int size)
    {
        var bmp = new Bitmap(size, size, PixelFormat.Format32bppArgb);
        using var g = Graphics.FromImage(bmp);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.Clear(Color.Transparent);

        float s = size / 512f;
        g.ScaleTransform(s, s);

        // Envelope back (#ea580c -> #9a3412)
        var backRect = new RectangleF(56, 80, 400, 370);
        using (var backPath = RoundedRect(backRect, 68))
        using (var backBrush = new LinearGradientBrush(backRect,
            Color.FromArgb(255, 0xEA, 0x58, 0x0C),
            Color.FromArgb(255, 0x9A, 0x34, 0x12),
            LinearGradientMode.Vertical))
        {
            g.FillPath(backBrush, backPath);
        }

        // White folded letter sheet inside envelope
        var sheetRect = new RectangleF(84, 92, 344, 300);
        using (var sheetPath = RoundedRect(sheetRect, 36))
        using (var sheetBrush = new SolidBrush(Color.White))
        using (var sheetBorder = new Pen(Color.FromArgb(255, 0xE2, 0xE8, 0xF0), 2f))
        {
            g.FillPath(sheetBrush, sheetPath);
            g.DrawPath(sheetBorder, sheetPath);
        }

        // Letter text lines
        FillPill(g, 132, 136, 144, 18, Color.FromArgb(220, 0x94, 0xA3, 0xB8));
        FillPill(g, 132, 172, 248, 18, Color.FromArgb(230, 0xCB, 0xD5, 0xE1));
        FillPill(g, 132, 208, 192, 18, Color.FromArgb(220, 0xE2, 0xE8, 0xF0));

        // Front pocket clipped to envelope rounded rect
        using (var clipPath = RoundedRect(backRect, 68))
        {
            g.SetClip(clipPath);
            var pocketPts = new[]
            {
                new PointF(50, 200),
                new PointF(256, 316),
                new PointF(462, 200),
                new PointF(462, 460),
                new PointF(50, 460),
            };
            using var frontBrush = new LinearGradientBrush(new RectangleF(50, 200, 412, 260),
                Color.FromArgb(255, 0xFB, 0x92, 0x3C),
                Color.FromArgb(255, 0xEA, 0x58, 0x0C),
                LinearGradientMode.Vertical);
            g.FillPolygon(frontBrush, pocketPts);

            using var highlightPen = new Pen(Color.FromArgb(190, 255, 255, 255), 4f);
            g.DrawLines(highlightPen, [new PointF(56, 200), new PointF(256, 316), new PointF(456, 200)]);
            g.ResetClip();
        }

        return bmp;
    }

    public static Bitmap RenderCalendarLogoBitmap(int size, int day)
    {
        var clamped = Math.Clamp(day, 1, 31);
        var bmp = new Bitmap(size, size, PixelFormat.Format32bppArgb);
        using var g = Graphics.FromImage(bmp);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        g.Clear(Color.Transparent);

        float s = size / 512f;
        g.ScaleTransform(s, s);

        var cardRect = new RectangleF(56, 84, 400, 372);
        using (var cardPath = RoundedRect(cardRect, 64))
        using (var cardBrush = new SolidBrush(Color.White))
        using (var borderPen = new Pen(Color.FromArgb(255, 0xCB, 0xD5, 0xE1), 6f))
        {
            g.FillPath(cardBrush, cardPath);

            // Top emerald green header (#16a34a -> #15803d) clipped to card
            g.SetClip(cardPath);
            var headerRect = new RectangleF(50, 80, 412, 124);
            using var headerBrush = new LinearGradientBrush(headerRect,
                Color.FromArgb(255, 0x16, 0xA3, 0x4A),
                Color.FromArgb(255, 0x15, 0x80, 0x3D),
                LinearGradientMode.Vertical);
            g.FillRectangle(headerBrush, headerRect);
            g.ResetClip();

            g.DrawPath(borderPen, cardPath);
        }

        // Silver binding rings
        FillPill(g, 148, 46, 36, 76, Color.FromArgb(255, 0xE2, 0xE8, 0xF0));
        FillPill(g, 328, 46, 36, 76, Color.FromArgb(255, 0xE2, 0xE8, 0xF0));

        // Emerald green day number (#15803d)
        using var numBrush = new SolidBrush(Color.FromArgb(255, 0x15, 0x80, 0x3D));
        using var font = new Font("Segoe UI", 190f, FontStyle.Bold, GraphicsUnit.Pixel);
        using var sf = new StringFormat
        {
            Alignment = StringAlignment.Center,
            LineAlignment = StringAlignment.Center,
        };
        g.DrawString(clamped.ToString(), font, numBrush, new RectangleF(56, 204, 400, 246), sf);

        return bmp;
    }

    private static void FillPill(Graphics g, float x, float y, float w, float h, Color color)
    {
        using var path = RoundedRect(new RectangleF(x, y, w, h), Math.Min(w, h) / 2f);
        using var brush = new SolidBrush(color);
        g.FillPath(brush, path);
    }

    private static GraphicsPath RoundedRect(RectangleF rect, float radius)
    {
        var path = new GraphicsPath();
        float d = radius * 2f;
        path.AddArc(rect.X, rect.Y, d, d, 180, 90);
        path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
        path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
        path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    /// <summary>
    /// Creates crisp 16x16 geometric vector icons matching shared/scripts/svg-icons.js and menu.js.
    /// </summary>
    public static FrameworkElement CreateSvgIcon(string type, Windows.UI.Color stroke, double size = 16)
    {
        var hex = $"#{stroke.A:X2}{stroke.R:X2}{stroke.G:X2}{stroke.B:X2}";
        var innerXaml = type switch
        {
            "menu" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.5" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Data="M 2,3.5 L 14,3.5 M 2,8 L 14,8 M 2,12.5 L 14,12.5" />
                """,
            "plus" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.5" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Data="M 8,2.5 L 8,13.5 M 2.5,8 L 13.5,8" />
                """,
            "close" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.4" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Data="M 3,3 L 13,13 M 13,3 L 3,13" />
                """,
            "back" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.5" StrokeStartLineCap="Round" StrokeEndLineCap="Round" StrokeLineJoin="Round" Data="M 12.5,8 L 3.5,8 M 7.5,4 L 3.5,8 L 7.5,12" />
                """,
            "update" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.6" StrokeStartLineCap="Round" StrokeEndLineCap="Round" StrokeLineJoin="Round" Data="M 8,12.5 L 8,3.5 M 4.5,7 L 8,3.5 L 11.5,7" />
                """,
            "gear" => $"""
                <Ellipse Canvas.Left="5.2" Canvas.Top="5.2" Width="5.6" Height="5.6" Stroke="{hex}" StrokeThickness="1.4" />
                <Path Stroke="{hex}" StrokeThickness="1.4" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Data="M8,1.5 L8,3.2 M8,12.8 L8,14.5 M1.5,8 L3.2,8 M12.8,8 L14.5,8 M3.4,3.4 L4.6,4.6 M11.4,11.4 L12.6,12.6 M3.4,12.6 L4.6,11.4 M11.4,4.6 L12.6,3.4" />
                """,
            "users" => $"""
                <Ellipse Canvas.Left="4" Canvas.Top="3" Width="5" Height="5" Stroke="{hex}" StrokeThickness="1.4" />
                <Path Stroke="{hex}" StrokeThickness="1.4" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Data="M 2,13.5 C 2,10.8 4,9.5 6.5,9.5 C 9,9.5 11,10.8 11,13.5" />
                <Ellipse Canvas.Left="9.7" Canvas.Top="4.2" Width="3.6" Height="3.6" Stroke="{hex}" StrokeThickness="1.3" />
                <Path Stroke="{hex}" StrokeThickness="1.3" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Data="M 11.5,9.8 C 13.2,9.8 14.5,10.9 14.5,13" />
                """,
            "shield" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.4" StrokeLineJoin="Round" Data="M 8,1.5 L 14,4 C 14,10 8,14.5 8,14.5 C 8,14.5 2,10 2,4 Z" />
                """,
            "info" => $"""
                <Ellipse Canvas.Left="1.5" Canvas.Top="1.5" Width="13" Height="13" Stroke="{hex}" StrokeThickness="1.4" />
                <Path Stroke="{hex}" StrokeThickness="1.5" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Data="M 8,7.2 L 8,11.5" />
                <Ellipse Canvas.Left="7.1" Canvas.Top="4.1" Width="1.8" Height="1.8" Fill="{hex}" />
                """,
            "bell" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.35" StrokeLineJoin="Round" Data="M 8,2 C 5.5,2 4.5,4 4.5,7 C 4.5,9.5 3,11 3,11 L 13,11 C 13,11 11.5,9.5 11.5,7 C 11.5,4 10.5,2 8,2 Z M 6.5,12 C 6.5,12.8 7.2,13.5 8,13.5 C 8.8,13.5 9.5,12.8 9.5,12" />
                """,
            "badge" => $"""
                <Rectangle Canvas.Left="2" Canvas.Top="3.5" Width="12" Height="9" RadiusX="2" RadiusY="2" Stroke="{hex}" StrokeThickness="1.4" />
                <Ellipse Canvas.Left="10.5" Canvas.Top="1" Width="5" Height="5" Fill="#FFEB4034" />
                """,
            "keyboard" => $"""
                <Rectangle Canvas.Left="1.5" Canvas.Top="3.5" Width="13" Height="9" RadiusX="1.5" RadiusY="1.5" Stroke="{hex}" StrokeThickness="1.35" />
                <Path Stroke="{hex}" StrokeThickness="1.4" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Data="M 4,6.5 L 5,6.5 M 7,6.5 L 9,6.5 M 11,6.5 L 12,6.5 M 4,9.5 L 12,9.5" />
                """,
            "login" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.35" StrokeStartLineCap="Round" StrokeEndLineCap="Round" StrokeLineJoin="Round" Data="M 6,3 L 3,3 C 2.4,3 2,3.4 2,4 L 2,12 C 2,12.6 2.4,13 3,13 L 6,13 M 9,11 L 12,8 L 9,5 M 5,8 L 12,8" />
                """,
            "link" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.35" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Data="M 6.5,9.5 C 5,11 3.5,11 2.5,10 C 1.5,9 1.5,7.5 3,6 L 5.5,3.5 C 7,2 8.5,2 9.5,3 M 9.5,6.5 C 11,5 12.5,5 13.5,6 C 14.5,7 14.5,8.5 13,10 L 10.5,12.5 C 9,14 7.5,14 6.5,13 M 5.5,10.5 L 10.5,5.5" />
                """,
            "mic" => $"""
                <Rectangle Canvas.Left="5.5" Canvas.Top="2" Width="5" Height="8" RadiusX="2.5" RadiusY="2.5" Stroke="{hex}" StrokeThickness="1.35" />
                <Path Stroke="{hex}" StrokeThickness="1.35" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Data="M 3,7 C 3,9.8 5.2,12 8,12 C 10.8,12 13,9.8 13,7 M 8,12 L 8,14.5 M 5.5,14.5 L 10.5,14.5" />
                """,
            "camera" => $"""
                <Rectangle Canvas.Left="2" Canvas.Top="4" Width="8.5" Height="8" RadiusX="1.5" RadiusY="1.5" Stroke="{hex}" StrokeThickness="1.35" />
                <Path Stroke="{hex}" StrokeThickness="1.35" StrokeLineJoin="Round" Data="M 10.5,6.5 L 14,4.5 L 14,11.5 L 10.5,9.5 Z" />
                """,
            "location" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.35" Data="M 8,1.5 C 5.5,1.5 3.5,3.5 3.5,6 C 3.5,9.5 8,14.5 8,14.5 C 8,14.5 12.5,9.5 12.5,6 C 12.5,3.5 10.5,1.5 8,1.5 Z" />
                <Ellipse Canvas.Left="6.2" Canvas.Top="4.2" Width="3.6" Height="3.6" Fill="{hex}" />
                """,
            "reload" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.5" StrokeStartLineCap="Round" StrokeEndLineCap="Round" StrokeLineJoin="Round" Data="M 13.5,8 A 5.5,5.5 0 1 1 12.1,4.35 M 13.5,2.5 L 13.5,5.25 L 10.75,5.25" />
                """,
            "zoom" => $"""
                <Ellipse Canvas.Left="2.5" Canvas.Top="2.5" Width="9" Height="9" Stroke="{hex}" StrokeThickness="1.5" />
                <Path Stroke="{hex}" StrokeThickness="1.5" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Data="M 10.5,10.5 L 14,14" />
                """,
            "fullscreen" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.5" StrokeStartLineCap="Round" StrokeEndLineCap="Round" StrokeLineJoin="Round" Data="M 2.5,6 L 2.5,2.5 L 6,2.5 M 10,2.5 L 13.5,2.5 L 13.5,6 M 13.5,10 L 13.5,13.5 L 10,13.5 M 6,13.5 L 2.5,13.5 L 2.5,10" />
                """,
            "exit" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.5" StrokeStartLineCap="Round" StrokeEndLineCap="Round" StrokeLineJoin="Round" Data="M 6,13.5 L 3.5,13.5 C 2.95,13.5 2.5,13.05 2.5,12.5 L 2.5,3.5 C 2.5,2.95 2.95,2.5 3.5,2.5 L 6,2.5 M 10.5,11 L 13.5,8 L 10.5,5 M 13.5,8 L 6,8" />
                """,
            "window" => $"""
                <Rectangle Canvas.Left="2" Canvas.Top="3" Width="12" Height="10" RadiusX="2" RadiusY="2" Stroke="{hex}" StrokeThickness="1.35" />
                <Path Stroke="{hex}" StrokeThickness="1.35" Data="M 2,6.2 L 14,6.2" />
                """,
            "lock" => $"""
                <Rectangle Canvas.Left="3.2" Canvas.Top="7.2" Width="9.6" Height="6.6" RadiusX="1.6" RadiusY="1.6" Stroke="{hex}" StrokeThickness="1.35" />
                <Path Stroke="{hex}" StrokeThickness="1.35" StrokeStartLineCap="Round" Data="M 5.4,7.2 L 5.4,5 C 5.4,3.5 6.5,2.4 8,2.4 C 9.5,2.4 10.6,3.5 10.6,5 L 10.6,7.2" />
                """,
            "code" => $"""
                <Path Stroke="{hex}" StrokeThickness="1.4" StrokeStartLineCap="Round" StrokeEndLineCap="Round" StrokeLineJoin="Round" Data="M 5.2,5 L 2.2,8 L 5.2,11 M 10.8,5 L 13.8,8 L 10.8,11 M 9.2,3.5 L 6.8,12.5" />
                """,
            _ => $"""
                <Ellipse Canvas.Left="3" Canvas.Top="3" Width="10" Height="10" Stroke="{hex}" StrokeThickness="1.4" />
                """,
        };

        var xaml = $"""
            <Viewbox xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" Width="{size}" Height="{size}">
                <Canvas Width="16" Height="16">
                    {innerXaml}
                </Canvas>
            </Viewbox>
            """;

        return (FrameworkElement)XamlReader.Load(xaml);
    }
}
