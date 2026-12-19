using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using Xunit;

namespace DesktopApps.Core.Tests;

public class VisualBaselineTests
{
    private static readonly (string Name, int Width, int Height)[] ExpectedScenarios =
    [
        ("01-mail-offline-splash.png", 1280, 800),
        ("02-calendar-offline-splash.png", 1280, 800),
        ("03-mail-titlebar-shell.png", 1280, 800),
        ("04-calendar-titlebar-shell.png", 1280, 800),
        ("05-mail-update-pill.png", 1280, 800),
        ("06-calendar-update-pill.png", 1280, 800),
        ("07-mail-welcome.png", 520, 650),
        ("08-calendar-welcome.png", 520, 650),
        ("09-mail-settings-general.png", 740, 620),
        ("10-calendar-settings-general.png", 740, 620),
        ("11-mail-settings-accounts.png", 740, 620),
        ("12-mail-settings-privacy.png", 740, 620),
        ("13-mail-settings-about.png", 740, 620),
        ("14-calendar-settings-about.png", 740, 620),
        ("15-floating-menu.png", 264, 260),
        ("16-mail-titlebar-avatars.png", 1280, 800),
        ("17-calendar-titlebar-avatars.png", 1280, 800),
    ];

    [Fact]
    public async Task AllWinUi3Screens_MatchVisualBaselines()
    {
        var winuiRoot = ResolveWinuiDirectory();
        var baselinesDir = Path.Combine(winuiRoot, "baselines");
        var outputDir = Path.Combine(winuiRoot, "screenshots");
        Directory.CreateDirectory(outputDir);

        var mailExe = ResolveAppExecutable(winuiRoot, "DesktopMail", "desktop-mail.exe");
        var calExe = ResolveAppExecutable(winuiRoot, "DesktopCalendar", "desktop-calendar.exe");

        Assert.True(File.Exists(mailExe), $"DesktopMail executable not found at {mailExe}. Build DesktopMail first.");
        Assert.True(File.Exists(calExe), $"DesktopCalendar executable not found at {calExe}. Build DesktopCalendar first.");

        var stageRoot = Path.Combine(Path.GetTempPath(), $"winui-shots-{Guid.NewGuid():N}");
        var mailStage = Path.Combine(stageRoot, "mail");
        var calStage = Path.Combine(stageRoot, "calendar");
        try
        {
            await Task.WhenAll(
                RunCaptureProcessAsync(mailExe, mailStage),
                RunCaptureProcessAsync(calExe, calStage));

            foreach (var f in Directory.GetFiles(outputDir, "*.png")) File.Delete(f);
            foreach (var stage in new[] { mailStage, calStage })
            {
                if (!Directory.Exists(stage)) continue;
                foreach (var f in Directory.GetFiles(stage, "*.png"))
                {
                    File.Copy(f, Path.Combine(outputDir, Path.GetFileName(f)), overwrite: true);
                }
            }
        }
        finally
        {
            try { Directory.Delete(stageRoot, recursive: true); } catch { }
        }

        var updateBaselines = Environment.GetEnvironmentVariable("UPDATE_WINUI_BASELINES") == "1";
        if (updateBaselines)
        {
            Directory.CreateDirectory(baselinesDir);
        }

        const int channelTolerance = 12;
        const double maxDiffPercent = 0.50;

        foreach (var (name, expectedW, expectedH) in ExpectedScenarios)
        {
            var actualPath = Path.Combine(outputDir, name);
            Assert.True(File.Exists(actualPath), $"Expected screenshot was not generated: {actualPath}");

            var fileInfo = new FileInfo(actualPath);
            Assert.True(fileInfo.Length > 3000, $"Screenshot {name} is suspiciously small ({fileInfo.Length} bytes).");

            using var actualBmp = new Bitmap(actualPath);
            Assert.Equal(expectedW, actualBmp.Width);
            Assert.Equal(expectedH, actualBmp.Height);

            if (name == "16-mail-titlebar-avatars.png" || name == "17-calendar-titlebar-avatars.png")
            {
                VerifyTitlebarAvatarRendering(actualBmp);
            }
            else if (name == "03-mail-titlebar-shell.png")
            {
                VerifyTitlebarFlushHeight(actualBmp);
            }
            else if (name == "11-mail-settings-accounts.png")
            {
                VerifyActivePillAlignment(actualBmp);
                VerifyColoredButtonCentering(actualBmp, 580, 98, 710, 140, "Add account button");
                VerifyLightButtonTextCentering(actualBmp, 610, 162, 705, 206, "Remove button");
            }
            else if (name == "07-mail-welcome.png" || name == "08-calendar-welcome.png")
            {
                VerifyColoredButtonCentering(actualBmp, 330, 580, 505, 640, $"{name} Accept & Continue button");
            }
            else if (name == "13-mail-settings-about.png" || name == "14-calendar-settings-about.png")
            {
                VerifyColoredButtonCentering(actualBmp, 530, 175, 705, 225, $"{name} Buy me a coffee button");
                VerifyLightButtonTextCentering(actualBmp, 550, 102, 705, 145, $"{name} Check for Updates button");
            }

            var baselinePath = Path.Combine(baselinesDir, name);
            if (updateBaselines)
            {
                File.Copy(actualPath, baselinePath, overwrite: true);
                continue;
            }

            Assert.True(File.Exists(baselinePath), $"Missing WinUI 3 baseline {baselinePath}. Run with UPDATE_WINUI_BASELINES=1 to generate.");

            using var baselineBmp = new Bitmap(baselinePath);
            Assert.Equal(baselineBmp.Width, actualBmp.Width);
            Assert.Equal(baselineBmp.Height, actualBmp.Height);

            var diffPath = Path.Combine(outputDir, Path.GetFileNameWithoutExtension(name) + ".diff.png");
            var diffPercent = CompareBitmaps(baselineBmp, actualBmp, channelTolerance, diffPath);
            if (diffPercent <= maxDiffPercent && File.Exists(diffPath))
            {
                File.Delete(diffPath);
            }

            Assert.True(
                diffPercent <= maxDiffPercent,
                $"Visual regression in {name}: {diffPercent:F3}% pixels differ (max allowed {maxDiffPercent}%). Diff saved to {diffPath}");
        }
    }

    private static void VerifyTitlebarAvatarRendering(Bitmap bmp)
    {
        var goldPixels = 0;
        var blueRingPixels = 0;
        var minRingY = int.MaxValue;
        var maxRingY = int.MinValue;
        var minRingX = int.MaxValue;
        var maxRingX = int.MinValue;

        for (var y = 1; y < 34 && y < bmp.Height; y++)
        {
            for (var x = 980; x < 1150 && x < bmp.Width; x++)
            {
                var c = bmp.GetPixel(x, y);
                if (c.R >= 220 && c.G >= 135 && c.G <= 185 && c.B <= 40)
                {
                    goldPixels++;
                }
                if (c.R <= 40 && c.G >= 95 && c.G <= 145 && c.B >= 185)
                {
                    blueRingPixels++;
                    if (y < minRingY) minRingY = y;
                    if (y > maxRingY) maxRingY = y;
                    if (x < minRingX) minRingX = x;
                    if (x > maxRingX) maxRingX = x;
                }
            }
        }

        Assert.True(goldPixels >= 80, $"Expected cached .img avatar pixels to render in titlebar, found only {goldPixels} gold pixels.");
        Assert.True(blueRingPixels >= 15, $"Expected active Win11Blue ring pixels in titlebar, found only {blueRingPixels}.");
        var ringHeight = maxRingY - minRingY + 1;
        Assert.True(ringHeight >= 22, $"Expected unclipped active ring height >= 22px, got {ringHeight}px ({minRingY}..{maxRingY}).");

        // Verify at least 1px of clear white titlebar background immediately above and below the active ring
        var centerX = (minRingX + maxRingX) / 2;
        var above = bmp.GetPixel(centerX, Math.Max(0, minRingY - 2));
        var below = bmp.GetPixel(centerX, Math.Min(bmp.Height - 1, maxRingY + 2));
        Assert.True(above.R >= 240 && above.G >= 240 && above.B >= 240, $"Active ring appears clipped at top (y={minRingY}, above={above}).");
        Assert.True(below.R >= 240 && below.G >= 240 && below.B >= 240, $"Active ring appears clipped at bottom (y={maxRingY}, below={below}).");
    }

    private static void VerifyActivePillAlignment(Bitmap bmp)
    {
        var dotMinY = int.MaxValue;
        var dotMaxY = int.MinValue;
        var textMinY = int.MaxValue;
        var textMaxY = int.MinValue;

        for (var y = 165; y < 198 && y < bmp.Height; y++)
        {
            for (var x = 460; x < 540 && x < bmp.Width; x++)
            {
                var c = bmp.GetPixel(x, y);
                if (c.R <= 60 && c.G >= 95 && c.G <= 155 && c.B >= 185)
                {
                    if (x < 480)
                    {
                        if (y < dotMinY) dotMinY = y;
                        if (y > dotMaxY) dotMaxY = y;
                    }
                    else
                    {
                        if (y < textMinY) textMinY = y;
                        if (y > textMaxY) textMaxY = y;
                    }
                }
            }
        }

        Assert.True(dotMinY <= dotMaxY, "Could not locate Active pill dot pixels in 11-mail-settings-accounts.png.");
        Assert.True(textMinY <= textMaxY, "Could not locate Active pill text pixels in 11-mail-settings-accounts.png.");
        var dotCenterY = (dotMinY + dotMaxY) / 2.0;
        var textCenterY = (textMinY + textMaxY) / 2.0;
        Assert.True(
            Math.Abs(dotCenterY - textCenterY) <= 1.0,
            $"Active pill dot (centerY={dotCenterY:F1}) is misaligned with 'Active' text (centerY={textCenterY:F1}).");
    }

    private static void VerifyTitlebarFlushHeight(Bitmap bmp)
    {
        // DWMWA_EXTENDED_FRAME_BOUNDS includes the 1px top window border (y=0).
        // With Row 0 set to (TitleBar.Height - 1px), the 31px titlebar ends at y=31 and body starts at y=32 (not y=33).
        var transitionY = -1;
        for (var y = 25; y < 38 && y < bmp.Height; y++)
        {
            var c = bmp.GetPixel(200, y);
            if (c.R < 248 && c.G < 248 && c.B < 248)
            {
                transitionY = y;
                break;
            }
        }
        Assert.True(transitionY is >= 30 and <= 32, $"Expected flush titlebar transition at y<=32 (zero 1px line below X button), got y={transitionY}.");
    }

    private static void VerifyColoredButtonCentering(Bitmap bmp, int x1, int y1, int x2, int y2, string label)
    {
        var bMinY = int.MaxValue;
        var bMaxY = int.MinValue;
        for (var y = y1; y <= y2 && y < bmp.Height; y++)
        {
            for (var x = x1; x <= x2 && x < bmp.Width; x++)
            {
                var c = bmp.GetPixel(x, y);
                if (c.R < 235 || c.G < 235 || c.B < 235)
                {
                    if (y < bMinY) bMinY = y;
                    if (y > bMaxY) bMaxY = y;
                }
            }
        }

        Assert.True(bMinY <= bMaxY, $"Could not locate {label} bounds.");
        var btnHeight = bMaxY - bMinY + 1;
        Assert.True(btnHeight >= 30, $"{label} height too small: {btnHeight}px.");

        var tMinY = int.MaxValue;
        var tMaxY = int.MinValue;
        for (var y = bMinY + 4; y <= bMaxY - 4 && y < bmp.Height; y++)
        {
            for (var x = x1; x <= x2 && x < bmp.Width; x++)
            {
                var c = bmp.GetPixel(x, y);
                if (c.R > 200 && c.G > 200 && c.B > 200)
                {
                    if (y < tMinY) tMinY = y;
                    if (y > tMaxY) tMaxY = y;
                }
            }
        }

        Assert.True(tMinY <= tMaxY, $"Could not locate white label pixels inside {label}.");
        var btnCenterY = (bMinY + bMaxY) / 2.0;
        var textCenterY = (tMinY + tMaxY) / 2.0;
        Assert.True(
            Math.Abs(textCenterY - btnCenterY) <= 1.0,
            $"{label} text is vertically off-center: btnCenter={btnCenterY:F1}, textCenter={textCenterY:F1}, delta={textCenterY - btnCenterY:+0.0;-0.0;0.0}px.");
    }

    private static void VerifyLightButtonTextCentering(Bitmap bmp, int x1, int y1, int x2, int y2, string label)
    {
        // Locate the top and bottom horizontal border lines of a white/light Fluent button (>= 20 neutral gray border pixels on the row)
        var bMinY = int.MaxValue;
        var bMaxY = int.MinValue;
        for (var y = y1; y <= y2 && y < bmp.Height; y++)
        {
            var borderHits = 0;
            for (var x = x1; x <= x2 && x < bmp.Width; x++)
            {
                var c = bmp.GetPixel(x, y);
                if (c.R <= 249 && c.G <= 249 && c.B <= 249 && c.R >= 180 && Math.Abs(c.R - c.G) <= 4 && Math.Abs(c.G - c.B) <= 4)
                {
                    borderHits++;
                }
            }
            if (borderHits >= 20)
            {
                if (y < bMinY) bMinY = y;
                if (y > bMaxY) bMaxY = y;
            }
        }

        Assert.True(bMinY <= bMaxY && (bMaxY - bMinY + 1) >= 28, $"Could not locate {label} border bounds ({bMinY}..{bMaxY}).");

        var tMinY = int.MaxValue;
        var tMaxY = int.MinValue;
        for (var y = bMinY + 5; y <= bMaxY - 5 && y < bmp.Height; y++)
        {
            for (var x = x1 + 6; x <= x2 - 6 && x < bmp.Width; x++)
            {
                var c = bmp.GetPixel(x, y);
                if (c.R < 185 || c.G < 185 || c.B < 185)
                {
                    if (y < tMinY) tMinY = y;
                    if (y > tMaxY) tMaxY = y;
                }
            }
        }

        Assert.True(tMinY <= tMaxY, $"Could not locate text pixels inside {label}.");
        var btnCenterY = (bMinY + bMaxY) / 2.0;
        var textCenterY = (tMinY + tMaxY) / 2.0;
        Assert.True(
            Math.Abs(textCenterY - btnCenterY) <= 1.5,
            $"{label} text is vertically off-center: btnCenter={btnCenterY:F1}, textCenter={textCenterY:F1}, delta={textCenterY - btnCenterY:+0.0;-0.0;0.0}px.");
    }

    private static string ResolveWinuiDirectory()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "DesktopApps.sln")))
        {
            dir = dir.Parent;
        }
        if (dir is null)
        {
            throw new DirectoryNotFoundException("Could not locate winui/DesktopApps.sln from test base directory.");
        }
        return dir.FullName;
    }

    private static string ResolveAppExecutable(string winuiRoot, string projectFolder, string exeName)
    {
        // ScreenshotHarness is compiled only in Debug (#if DEBUG), so always prefer the Debug binary.
        var debugCandidate = Path.Combine(winuiRoot, projectFolder, "bin", "x64", "Debug", "net8.0-windows10.0.19041.0", exeName);
        if (File.Exists(debugCandidate)) return debugCandidate;
        var releaseCandidate = Path.Combine(winuiRoot, projectFolder, "bin", "x64", "Release", "net8.0-windows10.0.19041.0", exeName);
        return File.Exists(releaseCandidate) ? releaseCandidate : debugCandidate;
    }

    private static async Task RunCaptureProcessAsync(string exePath, string outputDir)
    {
        using var proc = Process.Start(new ProcessStartInfo(exePath, $"\"--capture-screenshots={outputDir}\"")
        {
            UseShellExecute = false,
        }) ?? throw new InvalidOperationException($"Failed to start {exePath}");

        if (!proc.WaitForExit(TimeSpan.FromSeconds(40)))
        {
            try { proc.Kill(entireProcessTree: true); } catch { }
            Assert.Fail($"{Path.GetFileName(exePath)} screenshot capture timed out after 40s.");
        }
        await Task.CompletedTask;
        Assert.Equal(0, proc.ExitCode);
    }

    private static double CompareBitmaps(Bitmap expected, Bitmap actual, int tolerance, string diffOutPath)
    {
        var w = expected.Width;
        var h = expected.Height;
        var rect = new Rectangle(0, 0, w, h);

        var d1 = expected.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        var d2 = actual.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);

        var bytes = Math.Abs(d1.Stride) * h;
        var b1 = new byte[bytes];
        var b2 = new byte[bytes];
        Marshal.Copy(d1.Scan0, b1, 0, bytes);
        Marshal.Copy(d2.Scan0, b2, 0, bytes);

        expected.UnlockBits(d1);
        actual.UnlockBits(d2);

        var diffBuf = new byte[bytes];
        long diffPixels = 0;
        long totalPixels = (long)w * h;

        for (var y = 0; y < h; y++)
        {
            var row = y * Math.Abs(d1.Stride);
            for (var x = 0; x < w; x++)
            {
                var i = row + x * 4;
                var db = Math.Abs(b1[i] - b2[i]);
                var dg = Math.Abs(b1[i + 1] - b2[i + 1]);
                var dr = Math.Abs(b1[i + 2] - b2[i + 2]);
                var da = Math.Abs(b1[i + 3] - b2[i + 3]);

                if (dr > tolerance || dg > tolerance || db > tolerance || da > tolerance)
                {
                    diffPixels++;
                    diffBuf[i] = 0x20;
                    diffBuf[i + 1] = 0x20;
                    diffBuf[i + 2] = 0xEF; // Red highlight
                    diffBuf[i + 3] = 0xFF;
                }
                else
                {
                    var gray = (byte)((b1[i] + b1[i + 1] + b1[i + 2]) / 3);
                    diffBuf[i] = gray;
                    diffBuf[i + 1] = gray;
                    diffBuf[i + 2] = gray;
                    diffBuf[i + 3] = 0x55;
                }
            }
        }

        var pct = totalPixels > 0 ? (diffPixels * 100.0) / totalPixels : 0.0;
        if (diffPixels > 0)
        {
            using var diffBmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
            var dd = diffBmp.LockBits(rect, ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
            Marshal.Copy(diffBuf, 0, dd.Scan0, bytes);
            diffBmp.UnlockBits(dd);
            diffBmp.Save(diffOutPath, ImageFormat.Png);
        }

        return pct;
    }
}
