#if DEBUG
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using Microsoft.UI;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using WinRT.Interop;

namespace DesktopApps.Core;

public static partial class ScreenshotHarness
{
    [LibraryImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [LibraryImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    public static bool TryGetOutputDirectory(string[] args, out string outDir)
    {
        outDir = string.Empty;
        const string prefix = "--capture-screenshots=";
        foreach (var raw in args)
        {
            var trimmed = raw.Trim().Trim('"');
            if (trimmed.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
            {
                outDir = trimmed[prefix.Length..].Trim().Trim('"');
                return !string.IsNullOrWhiteSpace(outDir);
            }
        }
        return false;
    }

    public static async Task RunCaptureSuiteAsync(DesktopAppConfig config, string outDir)
    {
        Directory.CreateDirectory(outDir);
        var tempDataRoot = Path.Combine(Path.GetTempPath(), $"desktop-winui-harness-{config.Kind}-{Guid.NewGuid():N}");
        Directory.CreateDirectory(tempDataRoot);

        DesktopAppConfig.DataDirectoryOverride = tempDataRoot;
        DesktopAppConfig.DeterministicVersionOverride = "1.0.0-rc3";
        DesktopAppConfig.DebugPreviewOverride = false;
        BrandAssets.DeterministicDayOverride = 25;
        SettingsWindow.DeterministicAutostartOverride = false;
        SettingsWindow.DeterministicIsDefaultAppOverride = false;

        try
        {
            // Seed clean single-account state first (matching main's 01..18 baselines)
            var singleState = new AccountsState
            {
                ActiveAccountId = "default",
                Accounts = [AccountInfo.DefaultAccount()],
            };
            AccountsStore.Save(config, singleState);

            using var dummySingleInstance = SingleInstanceManager.CreateIsolatedForHarness(config);

            var mainWin = new MainWindow(config, dummySingleInstance, []);
            mainWin.Activate();
            await Task.Delay(550);

            var isMail = config.Kind == AppKind.Mail;
            var mainW = 1280;
            var mainH = 800;
            if (!isMail)
            {
                // Normalize main window shell baseline size to 1280x800 for consistent baseline comparison
                var mHwnd = WindowNative.GetWindowHandle(mainWin);
                AppWindow.GetFromWindowId(Win32Interop.GetWindowIdFromWindow(mHwnd))
                    .Resize(Win32InteropHelper.ScaleDipSize(mHwnd, mainW, mainH));
                await Task.Delay(200);
            }

            // 1. Titlebar Shell (03 / 04)
            DisableFocusVisualsForCapture(mainWin.Content);
            CaptureWindowToPng(mainWin, Path.Combine(outDir, isMail ? "03-mail-titlebar-shell.png" : "04-calendar-titlebar-shell.png"), mainW, mainH);

            // 2. Titlebar Update Pill (05 / 06)
            mainWin.SetUpdatePillPreview(true, "1.1.0");
            await Task.Delay(180);
            CaptureWindowToPng(mainWin, Path.Combine(outDir, isMail ? "05-mail-update-pill.png" : "06-calendar-update-pill.png"), mainW, mainH);
            mainWin.SetUpdatePillPreview(false);

            // 2b. Titlebar Multi-Account Stack with Cached .img Avatar & Active Ring (16 - Mail, 17 - Calendar)
            var avatarPath = TitleBarAccountStack.GetCachedAvatarPath(config, "acc-1");
            using (var avatarBmp = new System.Drawing.Bitmap(24, 24))
            using (var g = System.Drawing.Graphics.FromImage(avatarBmp))
            {
                g.Clear(System.Drawing.Color.FromArgb(255, 0xF5, 0x9E, 0x0B));
                avatarBmp.Save(avatarPath, System.Drawing.Imaging.ImageFormat.Png);
            }

            var avatarPreviewState = new AccountsState
            {
                ActiveAccountId = "acc-1",
                Accounts =
                [
                    new AccountInfo { Id = "acc-1", Email = "andrey@example.com", Name = "Andrey", AvatarUrl = "https://example.com/avatar.png", UnreadCount = isMail ? 5u : 0u },
                    new AccountInfo { Id = "acc-2", Email = "work@company.com", Name = "Work" },
                ],
            };
            mainWin.SetAccountsPreview(avatarPreviewState);
            await Task.Delay(250);
            CaptureWindowToPng(mainWin, Path.Combine(outDir, isMail ? "16-mail-titlebar-avatars.png" : "17-calendar-titlebar-avatars.png"), mainW, mainH);
            mainWin.SetAccountsPreview(singleState);
            await Task.Delay(120);

            // 3. Offline Splash (01 / 02)
            mainWin.SetOfflinePreview(true);
            await Task.Delay(220);
            CaptureWindowToPng(mainWin, Path.Combine(outDir, isMail ? "01-mail-offline-splash.png" : "02-calendar-offline-splash.png"), mainW, mainH);
            mainWin.SetOfflinePreview(false);

            // 4. First-Run Welcome Window (07 / 08)
            var welcomeWin = new WelcomeWindow(config, isRevisit: false);
            welcomeWin.Activate();
            await WaitForLoadedAndSettledAsync(welcomeWin.Content, 300);
            CaptureWindowToPng(welcomeWin, Path.Combine(outDir, isMail ? "07-mail-welcome.png" : "08-calendar-welcome.png"), WelcomeWindow.WindowWidthDip, WelcomeWindow.WindowHeightDip);
            welcomeWin.Close();

            // 5. Settings Window - General & About (+ Privacy & Accounts on Mail)
            var multiState = new AccountsState
            {
                ActiveAccountId = "acc-1",
                Accounts =
                [
                    new AccountInfo { Id = "acc-1", Email = "andrey@example.com", Name = "Andrey" },
                    new AccountInfo { Id = "acc-2", Email = "work@company.com", Name = "Work" },
                ],
            };

            var settingsWin = new SettingsWindow(
                config,
                multiState,
                initialTabIndex: 0,
                onStateChanged: () => { },
                onSwitchAccount: _ => { },
                onAddAccount: () => { },
                onOpenWelcome: () => { });
            DisableFocusVisualsForCapture(settingsWin.Content);
            settingsWin.Activate();
            await Task.Delay(400);

            CaptureWindowToPng(settingsWin, Path.Combine(outDir, isMail ? "09-mail-settings-general.png" : "10-calendar-settings-general.png"), 740, 620);

            if (isMail)
            {
                settingsWin.SelectTab("accounts");
                await Task.Delay(220);
                CaptureWindowToPng(settingsWin, Path.Combine(outDir, "11-mail-settings-accounts.png"), 740, 620);

                settingsWin.SelectTab("privacy");
                await Task.Delay(220);
                CaptureWindowToPng(settingsWin, Path.Combine(outDir, "12-mail-settings-privacy.png"), 740, 620);
            }

            settingsWin.SelectTab("about");
            await Task.Delay(250);
            CaptureWindowToPng(settingsWin, Path.Combine(outDir, isMail ? "13-mail-settings-about.png" : "14-calendar-settings-about.png"), 740, 620);
            settingsWin.Close();

            // 6. Floating Menu Window (15 - captured once from Mail)
            if (isMail)
            {
                var menuWin = new Window { ExtendsContentIntoTitleBar = true };
                var menuHwnd = WindowNative.GetWindowHandle(menuWin);
                var menuAppWin = AppWindow.GetFromWindowId(Win32Interop.GetWindowIdFromWindow(menuHwnd));
                menuAppWin.Resize(Win32InteropHelper.ScaleDipSize(menuHwnd, 264, 260));
                if (menuAppWin.Presenter is OverlappedPresenter mp)
                {
                    mp.IsResizable = false;
                    mp.IsMinimizable = false;
                    mp.IsMaximizable = false;
                    mp.SetBorderAndTitleBar(true, false);
                }
                menuWin.Content = mainWin.CreateMenuPreviewElement();
                DisableFocusVisualsForCapture(menuWin.Content);
                menuWin.Activate();
                await Task.Delay(320);
                CaptureWindowToPng(menuWin, Path.Combine(outDir, "15-floating-menu.png"), 264, 260);
                menuWin.Close();
            }

            mainWin.Close();
        }
        catch (Exception ex)
        {
            File.WriteAllText(Path.Combine(outDir, $"harness-error-{config.Kind}.txt"), ex.ToString());
        }
        finally
        {
            try { Directory.Delete(tempDataRoot, recursive: true); } catch { }
            Application.Current.Exit();
        }
    }

    [LibraryImport("dwmapi.dll")]
    private static partial int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

    private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;

    private static async Task WaitForLoadedAndSettledAsync(UIElement? root, int settleMs)
    {
        if (root is FrameworkElement fe && !fe.IsLoaded)
        {
            var tcs = new TaskCompletionSource();
            RoutedEventHandler? handler = null;
            handler = (_, _) =>
            {
                fe.Loaded -= handler;
                tcs.TrySetResult();
            };
            fe.Loaded += handler;
            await Task.WhenAny(tcs.Task, Task.Delay(1500));
        }
        DisableFocusVisualsForCapture(root);
        await Task.Delay(settleMs);
    }

    private static void DisableFocusVisualsForCapture(UIElement? root)
    {
        if (root is null) return;
        if (root is Microsoft.UI.Xaml.Controls.Control ctrl)
        {
            ctrl.UseSystemFocusVisuals = false;
        }
        var count = Microsoft.UI.Xaml.Media.VisualTreeHelper.GetChildrenCount(root);
        for (var i = 0; i < count; i++)
        {
            if (Microsoft.UI.Xaml.Media.VisualTreeHelper.GetChild(root, i) is UIElement child)
            {
                DisableFocusVisualsForCapture(child);
            }
        }
    }

    private static void CaptureWindowToPng(Window window, string outputPath, int targetWidth, int targetHeight)
    {
        var hwnd = WindowNative.GetWindowHandle(window);
        if (!GetWindowRect(hwnd, out var rect)) return;
        var rawW = Math.Max(1, rect.Right - rect.Left);
        var rawH = Math.Max(1, rect.Bottom - rect.Top);

        using var fullBmp = new Bitmap(rawW, rawH, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(fullBmp))
        {
            var hdc = g.GetHdc();
            PrintWindow(hwnd, hdc, 2); // PW_RENDERFULLCONTENT
            g.ReleaseHdc(hdc);
        }

        // Crop away the invisible DWM resize border / shadow margin (renders as black in PrintWindow).
        var crop = new Rectangle(0, 0, rawW, rawH);
        if (DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out var frame, Marshal.SizeOf<RECT>()) == 0)
        {
            var x = Math.Clamp(frame.Left - rect.Left, 0, rawW - 1);
            var y = Math.Clamp(frame.Top - rect.Top, 0, rawH - 1);
            var w = Math.Clamp(frame.Right - frame.Left, 1, rawW - x);
            var h = Math.Clamp(frame.Bottom - frame.Top, 1, rawH - y);
            crop = new Rectangle(x, y, w, h);
        }
        using var rawBmp = fullBmp.Clone(crop, PixelFormat.Format32bppArgb);
        rawW = rawBmp.Width;
        rawH = rawBmp.Height;

        if (rawW == targetWidth && rawH == targetHeight)
        {
            rawBmp.Save(outputPath, ImageFormat.Png);
            return;
        }

        using var scaledBmp = new Bitmap(targetWidth, targetHeight, PixelFormat.Format32bppArgb);
        using (var gs = Graphics.FromImage(scaledBmp))
        {
            gs.InterpolationMode = InterpolationMode.HighQualityBicubic;
            gs.SmoothingMode = SmoothingMode.HighQuality;
            gs.PixelOffsetMode = PixelOffsetMode.HighQuality;
            gs.DrawImage(rawBmp, new Rectangle(0, 0, targetWidth, targetHeight));
        }
        scaledBmp.Save(outputPath, ImageFormat.Png);
    }
}
#endif
