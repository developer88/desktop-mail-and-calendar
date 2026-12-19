using System;
using System.Runtime.InteropServices;

namespace DesktopApps.Core;

public static partial class Win32InteropHelper
{
    [LibraryImport("user32.dll")]
    private static partial uint GetDpiForWindow(IntPtr hwnd);

    [LibraryImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static partial bool AllowSetForegroundWindow(uint dwProcessId);

    [LibraryImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool SetForegroundWindow(IntPtr hWnd);

    [LibraryImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool BringWindowToTop(IntPtr hWnd);

    [LibraryImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [LibraryImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool IsIconic(IntPtr hWnd);

    [LibraryImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool IsWindowVisible(IntPtr hWnd);

    public const uint ASFW_ANY = 0xFFFFFFFF;
    private const int SW_SHOW = 5;
    private const int SW_RESTORE = 9;

    public static void BringWindowToFront(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return;
        if (IsIconic(hwnd))
        {
            ShowWindow(hwnd, SW_RESTORE);
        }
        else if (!IsWindowVisible(hwnd))
        {
            ShowWindow(hwnd, SW_SHOW);
        }
        BringWindowToTop(hwnd);
        SetForegroundWindow(hwnd);
    }

    [LibraryImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static partial bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

    [LibraryImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static partial bool UnregisterHotKey(IntPtr hWnd, int id);

    public const uint MOD_ALT = 0x0001;
    public const uint MOD_CONTROL = 0x0002;
    public const uint MOD_SHIFT = 0x0004;
    public const uint MOD_WIN = 0x0008;
    public const uint MOD_NOREPEAT = 0x4000;

    public const int WM_HOTKEY = 0x0312;
    public const int WM_GETMINMAXINFO = 0x0024;

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT
    {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MINMAXINFO
    {
        public POINT ptReserved;
        public POINT ptMaxSize;
        public POINT ptMaxPosition;
        public POINT ptMinTrackSize;
        public POINT ptMaxTrackSize;
    }

    public static double GetDpiScale(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return 1.0;
        var dpi = GetDpiForWindow(hwnd);
        return dpi > 0 ? dpi / 96.0 : 1.0;
    }

    public static Windows.Graphics.SizeInt32 ScaleDipSize(IntPtr hwnd, int widthDip, int heightDip)
    {
        var scale = GetDpiScale(hwnd);
        return new Windows.Graphics.SizeInt32(
            (int)Math.Round(widthDip * scale),
            (int)Math.Round(heightDip * scale));
    }

    public static Windows.Graphics.PointInt32 CalculateCenteredPosition(
        int ownerX,
        int ownerY,
        int ownerWidth,
        int ownerHeight,
        int childWidth,
        int childHeight,
        int workAreaX,
        int workAreaY,
        int workAreaWidth,
        int workAreaHeight)
    {
        var x = ownerX + (ownerWidth - childWidth) / 2;
        var y = ownerY + (ownerHeight - childHeight) / 2;

        if (workAreaWidth > 0)
        {
            var maxX = workAreaX + Math.Max(0, workAreaWidth - childWidth);
            x = Math.Clamp(x, workAreaX, maxX);
        }

        if (workAreaHeight > 0)
        {
            var maxY = workAreaY + Math.Max(0, workAreaHeight - childHeight);
            y = Math.Clamp(y, workAreaY, maxY);
        }

        return new Windows.Graphics.PointInt32(x, y);
    }

    public static void CenterOverOwner(Microsoft.UI.Windowing.AppWindow? childAppWindow, IntPtr ownerHwnd)
    {
        if (childAppWindow is null) return;
        try
        {
            var childSize = childAppWindow.Size;
            if (ownerHwnd != IntPtr.Zero)
            {
                var ownerId = Microsoft.UI.Win32Interop.GetWindowIdFromWindow(ownerHwnd);
                var ownerAppWindow = Microsoft.UI.Windowing.AppWindow.GetFromWindowId(ownerId);
                var display = Microsoft.UI.Windowing.DisplayArea.GetFromWindowId(
                    ownerId, Microsoft.UI.Windowing.DisplayAreaFallback.Primary);
                var work = display.WorkArea;
                var ownerPos = ownerAppWindow.Position;
                var ownerSize = ownerAppWindow.Size;

                childAppWindow.Move(CalculateCenteredPosition(
                    ownerPos.X, ownerPos.Y, ownerSize.Width, ownerSize.Height,
                    childSize.Width, childSize.Height,
                    work.X, work.Y, work.Width, work.Height));
                return;
            }

            var fallbackDisplay = Microsoft.UI.Windowing.DisplayArea.Primary;
            var fallbackWork = fallbackDisplay.WorkArea;
            childAppWindow.Move(CalculateCenteredPosition(
                fallbackWork.X, fallbackWork.Y, fallbackWork.Width, fallbackWork.Height,
                childSize.Width, childSize.Height,
                fallbackWork.X, fallbackWork.Y, fallbackWork.Width, fallbackWork.Height));
        }
        catch
        {
            // Keep default OS placement if DisplayArea/AppWindow bounds are unavailable
        }
    }

    // ITaskbarList3 COM interop for taskbar overlay badge
    [ComImport]
    [Guid("EA1AFB91-9E28-4B86-90E9-9E9F8A5EEFAF")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ITaskbarList3
    {
        void HrInit();
        void AddTab(IntPtr hwnd);
        void DeleteTab(IntPtr hwnd);
        void ActivateTab(IntPtr hwnd);
        void SetActiveAlt(IntPtr hwnd);
        void MarkFullscreenWindow(IntPtr hwnd, [MarshalAs(UnmanagedType.Bool)] bool fFullscreen);
        void SetProgressValue(IntPtr hwnd, ulong ullCompleted, ulong ullTotal);
        void SetProgressState(IntPtr hwnd, int tbpFlags);
        void RegisterTab(IntPtr hwndTab, IntPtr hwndMDI);
        void UnregisterTab(IntPtr hwndTab);
        void SetTabOrder(IntPtr hwndTab, IntPtr hwndInsertBefore);
        void SetTabActive(IntPtr hwndTab, IntPtr hwndMDI, uint dwReserved);
        void ThumbBarAddButtons(IntPtr hwnd, uint cButtons, IntPtr pButtons);
        void ThumbBarUpdateButtons(IntPtr hwnd, uint cButtons, IntPtr pButtons);
        void ThumbBarSetImageList(IntPtr hwnd, IntPtr himl);
        void SetOverlayIcon(IntPtr hwnd, IntPtr hIcon, [MarshalAs(UnmanagedType.LPWStr)] string? pszDescription);
        void SetThumbnailTooltip(IntPtr hwnd, [MarshalAs(UnmanagedType.LPWStr)] string? pszTip);
        void SetThumbnailClip(IntPtr hwnd, IntPtr prcClip);
    }

    [ComImport]
    [Guid("56FDF344-FD6D-11d0-958A-006097C9A090")]
    [ClassInterface(ClassInterfaceType.None)]
    private class TaskbarList { }

    [ThreadStatic]
    private static ITaskbarList3? _taskbarList;

    [ThreadStatic]
    private static int _taskbarListThreadId;

    internal static bool IsTaskbarListOwnedByCurrentThread() =>
        _taskbarList is null || _taskbarListThreadId == Environment.CurrentManagedThreadId;

    public static void SetTaskbarOverlayIcon(IntPtr hwnd, IntPtr hIcon, string? description)
    {
        if (hwnd == IntPtr.Zero) return;
        try
        {
            var currentThreadId = Environment.CurrentManagedThreadId;
            var taskbar = _taskbarList;
            if (taskbar is null || _taskbarListThreadId != currentThreadId)
            {
                taskbar = (ITaskbarList3)new TaskbarList();
                taskbar.HrInit();
                _taskbarList = taskbar;
                _taskbarListThreadId = currentThreadId;
            }
            taskbar.SetOverlayIcon(hwnd, hIcon, description);
        }
        catch
        {
            // Release stale RCW (e.g. if Explorer restarted) and ignore if taskbar COM is unavailable
            ReleaseTaskbarList();
        }
    }

    public static void ReleaseTaskbarList()
    {
        var taskbar = _taskbarList;
        _taskbarList = null;
        _taskbarListThreadId = 0;
        if (taskbar is not null)
        {
            try { Marshal.ReleaseComObject(taskbar); } catch { }
        }
    }

    // Win32 Window Subclassing for WM_HOTKEY
    public delegate IntPtr SubclassProc(IntPtr hWnd, uint uMsg, IntPtr wParam, IntPtr lParam, UIntPtr uIdSubclass, UIntPtr dwRefData);

    [DllImport("comctl32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool SetWindowSubclass(IntPtr hWnd, SubclassProc pfnSubclass, UIntPtr uIdSubclass, UIntPtr dwRefData);

    [DllImport("comctl32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool RemoveWindowSubclass(IntPtr hWnd, SubclassProc pfnSubclass, UIntPtr uIdSubclass);

    [DllImport("comctl32.dll")]
    public static extern IntPtr DefSubclassProc(IntPtr hWnd, uint uMsg, IntPtr wParam, IntPtr lParam);
}
