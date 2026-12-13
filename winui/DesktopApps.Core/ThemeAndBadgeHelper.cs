using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;

namespace DesktopApps.Core;

public static partial class ThemeAndBadgeHelper
{
    public static uint? ParseUnreadCountFromTitle(string? title)
    {
        if (string.IsNullOrEmpty(title)) return null;
        var start = title.IndexOf('(');
        if (start < 0) return null;
        var end = title.IndexOf(')', start);
        if (end < 0) return null;

        var inner = title[(start + 1)..end].Replace(",", "").Trim();
        if (inner.EndsWith('+') && uint.TryParse(inner[..^1], out var plusVal))
        {
            return plusVal;
        }

        if (inner.EndsWith("k", StringComparison.OrdinalIgnoreCase)
            && float.TryParse(inner[..^1], out var kVal)
            && kVal >= 0)
        {
            return (uint)(kVal * 1000f);
        }

        return uint.TryParse(inner, out var val) ? val : null;
    }

    public static string FormatUnreadBadgeText(uint count)
    {
        if (count == 0) return string.Empty;
        if (count <= 999) return count.ToString();
        if (count < 1_000_000) return $"{count / 1000}K";
        return $"{count / 1_000_000}M";
    }

    /// <summary>
    /// Renders a Telegram-style vivid red pill unread counter badge (#eb4034) at exact per-window DPI icon dimensions.
    /// </summary>
    [LibraryImport("user32.dll")]
    private static partial int GetSystemMetrics(int nIndex);

    [LibraryImport("user32.dll")]
    private static partial int GetSystemMetricsForDpi(int nIndex, uint dpi);

    [LibraryImport("user32.dll")]
    private static partial uint GetDpiForWindow(IntPtr hwnd);

    private const int SM_CXSMICON = 49;

    public static uint GetWindowDpi(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return 0;
        return GetDpiForWindow(hwnd);
    }

    public static IntPtr CreateMailUnreadOverlayHIcon(uint count, uint dpi = 0)
    {
        if (count == 0) return IntPtr.Zero;
        var text = FormatUnreadBadgeText(count);

        var rawSize = dpi > 0 ? GetSystemMetricsForDpi(SM_CXSMICON, dpi) : GetSystemMetrics(SM_CXSMICON);
        var iconSize = Math.Clamp(rawSize, 16, 48);
        using var bmp = new Bitmap(iconSize, iconSize, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
        using var g = Graphics.FromImage(bmp);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.None;
        g.TextRenderingHint = TextRenderingHint.AntiAlias;
        g.Clear(Color.Transparent);

        var scale = iconSize / 16f;
        var padX = 0.5f * scale;
        var padY = 1.75f * scale;
        var rect = new RectangleF(padX, padY, iconSize - padX * 2f, iconSize - padY * 2f);
        var radius = Math.Min(rect.Height / 2f, 5.5f * scale);

        using var brush = new SolidBrush(Color.FromArgb(255, 0xEB, 0x40, 0x34));
        using var path = CreateRoundedRectPath(rect, radius);
        g.FillPath(brush, path);

        var fontSize = (text.Length >= 3 ? 6.4f : text.Length == 2 ? 7.8f : 9.0f) * scale;
        using var font = new Font("Segoe UI", fontSize, FontStyle.Bold, GraphicsUnit.Pixel);
        using var white = new SolidBrush(Color.White);
        using var sf = new StringFormat
        {
            Alignment = StringAlignment.Center,
            LineAlignment = StringAlignment.Center,
        };
        g.DrawString(text, font, white, rect, sf);

        return bmp.GetHicon();
    }

    /// <summary>
    /// Renders today's day of the month (1-31) cleanly onto a crisp emerald green (#15803d) calendar card icon.
    /// Strictly no corner dots or overlay badges.
    /// </summary>
    public static IntPtr CreateCalendarDayHIcon(int day)
    {
        var clamped = Math.Clamp(day, 1, 31);
        using var bmp = new Bitmap(64, 64, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
        using var g = Graphics.FromImage(bmp);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        g.Clear(Color.Transparent);

        // White card body
        using var cardBrush = new SolidBrush(Color.White);
        using var cardPath = CreateRoundedRectPath(new RectangleF(6, 10, 52, 48), 10f);
        g.FillPath(cardBrush, cardPath);

        // Emerald green top header (#15803d)
        using var headerBrush = new SolidBrush(Color.FromArgb(255, 0x15, 0x80, 0x3D));
        using var headerPath = CreateRoundedRectPath(new RectangleF(6, 10, 52, 16), 8f);
        g.FillPath(headerBrush, headerPath);
        g.FillRectangle(headerBrush, 6, 18, 52, 8);

        // Silver binding rings
        using var ringBrush = new SolidBrush(Color.FromArgb(255, 0xCB, 0xD5, 0xE1));
        g.FillEllipse(ringBrush, 16, 4, 7, 11);
        g.FillEllipse(ringBrush, 41, 4, 7, 11);

        // Day number in emerald green (#15803d) — never Google blue
        using var textBrush = new SolidBrush(Color.FromArgb(255, 0x15, 0x80, 0x3D));
        using var font = new Font("Segoe UI", 24f, FontStyle.Bold, GraphicsUnit.Pixel);
        using var sf = new StringFormat
        {
            Alignment = StringAlignment.Center,
            LineAlignment = StringAlignment.Center,
        };
        g.DrawString(clamped.ToString(), font, textBrush, new RectangleF(6, 26, 52, 30), sf);

        return bmp.GetHicon();
    }

    private static GraphicsPath CreateRoundedRectPath(RectangleF rect, float radius)
    {
        var path = new GraphicsPath();
        var d = radius * 2f;
        path.AddArc(rect.X, rect.Y, d, d, 180, 90);
        path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
        path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
        path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    [LibraryImport("user32.dll", SetLastError = true)]
    private static partial IntPtr SendMessageW(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

    [LibraryImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static partial bool DestroyIcon(IntPtr hIcon);

    private const uint WM_SETICON = 0x0080;
    private static readonly IntPtr ICON_SMALL = new(0);
    private static readonly IntPtr ICON_BIG = new(1);

    public static void SetWindowIcon(IntPtr hwnd, IntPtr hIcon)
    {
        if (hwnd == IntPtr.Zero || hIcon == IntPtr.Zero) return;
        SendMessageW(hwnd, WM_SETICON, ICON_SMALL, hIcon);
        SendMessageW(hwnd, WM_SETICON, ICON_BIG, hIcon);
    }

    /// <summary>
    /// Computes the average opaque RGB color across the top <paramref name="rowCount"/> pixel rows
    /// of an encoded image stream (such as a WebView2 CapturePreviewAsync PNG).
    /// </summary>
    public static Windows.UI.Color? SampleTopLineAverageColor(System.IO.Stream imageStream, int rowCount = 2)
    {
        if (imageStream is null) return null;
        try
        {
            if (imageStream.CanSeek)
            {
                imageStream.Position = 0;
            }
            using var bmp = new Bitmap(imageStream);
            return SampleTopLineAverageColor(bmp, rowCount);
        }
        catch
        {
            return null;
        }
    }

    /// <summary>
    /// Computes the average opaque RGB color across the top <paramref name="rowCount"/> pixel rows
    /// of a <see cref="Bitmap"/>.
    /// </summary>
    public static Windows.UI.Color? SampleTopLineAverageColor(Bitmap bitmap, int rowCount = 2)
    {
        if (bitmap is null || bitmap.Width <= 0 || bitmap.Height <= 0) return null;

        var rows = Math.Clamp(rowCount, 1, Math.Min(4, bitmap.Height));
        var rect = new Rectangle(0, 0, bitmap.Width, rows);
        var data = bitmap.LockBits(
            rect,
            System.Drawing.Imaging.ImageLockMode.ReadOnly,
            System.Drawing.Imaging.PixelFormat.Format32bppArgb);
        try
        {
            long sumR = 0, sumG = 0, sumB = 0, count = 0;
            var stride = Math.Abs(data.Stride);
            var rowBytes = new byte[stride];
            for (var y = 0; y < rows; y++)
            {
                var rowPtr = IntPtr.Add(data.Scan0, y * data.Stride);
                Marshal.Copy(rowPtr, rowBytes, 0, stride);
                for (var x = 0; x < bitmap.Width; x++)
                {
                    var idx = x * 4;
                    var b = rowBytes[idx];
                    var g = rowBytes[idx + 1];
                    var r = rowBytes[idx + 2];
                    var a = rowBytes[idx + 3];
                    if (a == 0) continue;
                    sumR += r;
                    sumG += g;
                    sumB += b;
                    count++;
                }
            }

            if (count == 0) return null;
            return Windows.UI.Color.FromArgb(
                255,
                (byte)(sumR / count),
                (byte)(sumG / count),
                (byte)(sumB / count));
        }
        finally
        {
            bitmap.UnlockBits(data);
        }
    }
}
