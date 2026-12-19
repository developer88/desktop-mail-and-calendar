using System;
using System.Runtime.InteropServices;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Input;
using Windows.System;

namespace DesktopApps.Core;

public sealed partial class MainWindow
{
    private void RegisterKeyboardAccelerators()
    {
        void AddAccel(VirtualKey key, VirtualKeyModifiers mods, Action action)
        {
            var accel = new KeyboardAccelerator { Key = key, Modifiers = mods };
            accel.Invoked += (_, e) =>
            {
                e.Handled = true;
                action();
            };
            _rootGrid.KeyboardAccelerators.Add(accel);
        }

        AddAccel(VirtualKey.R, VirtualKeyModifiers.Control, () => ActiveWebView?.Reload());
        AddAccel(VirtualKey.F5, VirtualKeyModifiers.None, () => ActiveWebView?.Reload());
        AddAccel(VirtualKey.F11, VirtualKeyModifiers.None, ToggleFullscreen);
        AddAccel(VirtualKey.Left, VirtualKeyModifiers.Menu, () =>
        {
            if (_subviewWebView.Visibility == Visibility.Visible) CloseSubview();
        });
        AddAccel(VirtualKey.Add, VirtualKeyModifiers.Control, () => SetZoom(_zoomFactor + 0.1));
        AddAccel(VirtualKey.Subtract, VirtualKeyModifiers.Control, () => SetZoom(_zoomFactor - 0.1));
        AddAccel(VirtualKey.Number0, VirtualKeyModifiers.Control, () => SetZoom(1.0));
    }

    private void InstallWindowSubclassAndHotkeys()
    {
        if (_subclassProc is null)
        {
            _subclassProc = WindowSubclassProc;
            Win32InteropHelper.SetWindowSubclass(_hwnd, _subclassProc, 1, 0);
        }
        ApplyGlobalHotkeys();
    }

    private (bool PrimaryOk, string? PrimaryErr, bool TasksOk, string? TasksErr) ApplyGlobalHotkeys()
    {
        Win32InteropHelper.UnregisterHotKey(_hwnd, HotkeyIdPrimary);
        Win32InteropHelper.UnregisterHotKey(_hwnd, HotkeyIdTasks);

        var primaryOk = true;
        string? primaryErr = null;
        if (_accountsState.GlobalHotkeyEnabled)
        {
            var sc = _accountsState.EffectivePrimaryHotkey(_config.Kind);
            if (!HotkeyParser.TryParse(sc, out var parsed, out var err) || parsed is null)
            {
                primaryOk = false;
                primaryErr = err;
            }
            else if (!Win32InteropHelper.RegisterHotKey(_hwnd, HotkeyIdPrimary, parsed.Modifiers | Win32InteropHelper.MOD_NOREPEAT, parsed.Vk))
            {
                primaryOk = false;
                primaryErr = $"Shortcut '{parsed.Canonical}' is already in use by another app.";
            }
        }

        var tasksOk = true;
        string? tasksErr = null;
        if (_config.Kind == AppKind.Calendar && _accountsState.TasksHotkeyEnabled)
        {
            var sc = _accountsState.EffectiveTasksHotkey();
            if (!HotkeyParser.TryParse(sc, out var parsed, out var err) || parsed is null)
            {
                tasksOk = false;
                tasksErr = err;
            }
            else if (!Win32InteropHelper.RegisterHotKey(_hwnd, HotkeyIdTasks, parsed.Modifiers | Win32InteropHelper.MOD_NOREPEAT, parsed.Vk))
            {
                tasksOk = false;
                tasksErr = $"Shortcut '{parsed.Canonical}' is already in use by another app.";
            }
        }

        return (primaryOk, primaryErr, tasksOk, tasksErr);
    }

    private void UnregisterGlobalHotkeys()
    {
        Win32InteropHelper.UnregisterHotKey(_hwnd, HotkeyIdPrimary);
        Win32InteropHelper.UnregisterHotKey(_hwnd, HotkeyIdTasks);
        if (_subclassProc is not null)
        {
            Win32InteropHelper.RemoveWindowSubclass(_hwnd, _subclassProc, 1);
            _subclassProc = null;
        }
    }

    private IntPtr WindowSubclassProc(IntPtr hWnd, uint uMsg, IntPtr wParam, IntPtr lParam, UIntPtr uIdSubclass, UIntPtr dwRefData)
    {
        if (uMsg == Win32InteropHelper.WM_GETMINMAXINFO && lParam != IntPtr.Zero)
        {
            var scale = Win32InteropHelper.GetDpiScale(hWnd);
            var mmi = Marshal.PtrToStructure<Win32InteropHelper.MINMAXINFO>(lParam);
            mmi.ptMinTrackSize.X = (int)Math.Round(_config.MinWidth * scale);
            mmi.ptMinTrackSize.Y = (int)Math.Round(_config.MinHeight * scale);
            Marshal.StructureToPtr(mmi, lParam, false);
            return IntPtr.Zero;
        }

        if (uMsg == Win32InteropHelper.WM_HOTKEY)
        {
            var id = wParam.ToInt32();
            DispatcherQueue.TryEnqueue(() =>
            {
                FocusMainWindow();
                if (ActiveWebView is not { } wv) return;

                if (_config.Kind == AppKind.Mail && id == HotkeyIdPrimary)
                {
                    var curUrl = wv.Source?.AbsoluteUri ?? "";
                    if (!NavigationPolicy.IsAuthFlow(curUrl))
                    {
                        wv.Source = new Uri(ProtocolHandler.MailComposeTargetUrl(curUrl));
                    }
                }
                else if (_config.Kind == AppKind.Calendar)
                {
                    var target = HotkeyParser.CalendarViewTargetUrl(wv.Source?.AbsoluteUri, tasksView: id == HotkeyIdTasks);
                    if (!string.IsNullOrEmpty(target))
                    {
                        wv.Source = new Uri(target);
                    }
                }
            });
        }

        return Win32InteropHelper.DefSubclassProc(hWnd, uMsg, wParam, lParam);
    }

    private void FocusMainWindow()
    {
        if (_appWindow?.Presenter is OverlappedPresenter p && p.State == OverlappedPresenterState.Minimized)
        {
            p.Restore();
        }
        _appWindow?.Show();
        Win32InteropHelper.BringWindowToFront(_hwnd);
        Activate();
    }
}
