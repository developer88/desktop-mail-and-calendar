using System;
using System.Collections.Generic;
using Microsoft.UI;
using Microsoft.UI.Text;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Windows.System;
using Windows.UI;

namespace DesktopApps.Core;

internal static class HotkeyRecorderControl
{
    public static Border BuildHotkeyCard(
        SettingsPageChrome chrome,
        DesktopAppConfig config,
        AccountsState state,
        Func<(bool PrimaryOk, string? PrimaryErr, bool TasksOk, string? TasksErr)>? onApplyHotkeys,
        string title,
        string description,
        string defaultShortcut,
        Func<string> getCurrentShortcut,
        Action<string?> setShortcut,
        Func<bool> getEnabled,
        Action<bool> setEnabled,
        bool isTasksHotkey)
    {
        var isDark = chrome.IsDark;
        var errorText = new TextBlock
        {
            FontSize = 11.5,
            Foreground = new SolidColorBrush(FluentStyles.DangerRed),
            Visibility = Visibility.Collapsed,
            Margin = new Thickness(0, 3, 0, 0),
        };

        var shortcutBtn = FluentStyles.CreateStandardButton(getCurrentShortcut(), isDark, chrome.FgPrimary, minWidth: 132);
        shortcutBtn.FontFamily = new FontFamily("Cascadia Mono, Consolas, Segoe UI");
        shortcutBtn.FontSize = 12;
        shortcutBtn.FontWeight = FontWeights.SemiBold;
        shortcutBtn.CornerRadius = new CornerRadius(6);
        shortcutBtn.UseSystemFocusVisuals = false;
        ToolTipService.SetToolTip(shortcutBtn, $"Click and press a key combination (e.g. {defaultShortcut})");

        var isRecording = false;
        void StopRecording(bool restoreText = true)
        {
            if (!isRecording) return;
            isRecording = false;
            if (restoreText)
            {
                FluentStyles.SetButtonText(shortcutBtn, getCurrentShortcut());
            }
            FluentStyles.ApplyButtonStateBrushes(
                shortcutBtn,
                bgNormal: isDark ? Color.FromArgb(255, 0x32, 0x32, 0x32) : Colors.White,
                bgHover: isDark ? Color.FromArgb(255, 0x3D, 0x3D, 0x3D) : Color.FromArgb(255, 0xF3, 0xF4, 0xF6),
                bgPressed: isDark ? Color.FromArgb(255, 0x29, 0x29, 0x29) : Color.FromArgb(255, 0xE5, 0xE7, 0xEB),
                fgNormal: chrome.FgPrimary,
                fgHover: isDark ? Colors.White : Color.FromArgb(255, 0x0F, 0x17, 0x2A),
                borderNormal: isDark ? Color.FromArgb(42, 255, 255, 255) : Color.FromArgb(40, 0, 0, 0),
                borderHover: isDark ? Color.FromArgb(68, 255, 255, 255) : Color.FromArgb(65, 0, 0, 0));
        }

        shortcutBtn.Click += (_, _) =>
        {
            isRecording = true;
            FluentStyles.SetButtonText(shortcutBtn, "Press keys...");
            var focusBorder = FluentStyles.Win11Blue;
            FluentStyles.ApplyButtonStateBrushes(
                shortcutBtn,
                bgNormal: isDark ? Color.FromArgb(255, 0x1E, 0x29, 0x3B) : Color.FromArgb(255, 0xF0, 0xF7, 0xFF),
                bgHover: isDark ? Color.FromArgb(255, 0x1E, 0x29, 0x3B) : Color.FromArgb(255, 0xF0, 0xF7, 0xFF),
                bgPressed: isDark ? Color.FromArgb(255, 0x1E, 0x29, 0x3B) : Color.FromArgb(255, 0xE0, 0xEF, 0xFF),
                fgNormal: FluentStyles.Win11Blue,
                fgHover: FluentStyles.Win11Blue,
                borderNormal: focusBorder,
                borderHover: focusBorder);
        };
        shortcutBtn.LostFocus += (_, _) => StopRecording(restoreText: true);

        var resetBtn = FluentStyles.CreateStandardButton("Reset", isDark, chrome.FgPrimary);
        resetBtn.Visibility = string.Equals(getCurrentShortcut().Trim(), defaultShortcut, StringComparison.OrdinalIgnoreCase)
            ? Visibility.Collapsed
            : Visibility.Visible;

        void CommitShortcut(string candidate)
        {
            if (!HotkeyParser.TryParse(candidate, out var parsed, out var parseErr) || parsed is null)
            {
                errorText.Text = parseErr;
                errorText.Visibility = Visibility.Visible;
                StopRecording(restoreText: true);
                return;
            }

            setShortcut(parsed.Canonical);
            AccountsStore.Save(config, state);
            isRecording = false;
            FluentStyles.SetButtonText(shortcutBtn, parsed.Canonical);
            StopRecording(restoreText: false);
            resetBtn.Visibility = string.Equals(parsed.Canonical, defaultShortcut, StringComparison.OrdinalIgnoreCase)
                ? Visibility.Collapsed
                : Visibility.Visible;

            if (onApplyHotkeys is not null)
            {
                var res = onApplyHotkeys();
                var err = isTasksHotkey ? res.TasksErr : res.PrimaryErr;
                if (!string.IsNullOrEmpty(err))
                {
                    errorText.Text = err;
                    errorText.Visibility = Visibility.Visible;
                    return;
                }
            }

            errorText.Visibility = Visibility.Collapsed;
        }

        shortcutBtn.PreviewKeyDown += (_, e) =>
        {
            if (!isRecording) return;
            if (e.Key == VirtualKey.Escape)
            {
                StopRecording(restoreText: true);
                e.Handled = true;
                return;
            }

            var captured = TryCaptureKeyCombo(e.Key);
            if (!string.IsNullOrEmpty(captured))
            {
                e.Handled = true;
                CommitShortcut(captured);
            }
        };

        resetBtn.Click += (_, _) => CommitShortcut(defaultShortcut);

        var toggle = FluentStyles.CreateToggleSwitch(getEnabled(), isDark, enabled =>
        {
            setEnabled(enabled);
            AccountsStore.Save(config, state);
            onApplyHotkeys?.Invoke();
        });

        var right = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8, VerticalAlignment = VerticalAlignment.Center };
        right.Children.Add(shortcutBtn);
        right.Children.Add(resetBtn);
        right.Children.Add(toggle);

        return chrome.CreateCard("keyboard", title, description, right, extraBottomElement: errorText);
    }

    public static string? TryCaptureKeyCombo(VirtualKey key)
    {
        if (key is VirtualKey.Control or VirtualKey.LeftControl or VirtualKey.RightControl
            or VirtualKey.Menu or VirtualKey.LeftMenu or VirtualKey.RightMenu
            or VirtualKey.Shift or VirtualKey.LeftShift or VirtualKey.RightShift
            or VirtualKey.LeftWindows or VirtualKey.RightWindows or VirtualKey.Tab)
        {
            return null;
        }

        var mods = new List<string>(4);
        if (IsKeyDown(VirtualKey.LeftWindows) || IsKeyDown(VirtualKey.RightWindows)) mods.Add("Win");
        if (IsKeyDown(VirtualKey.Control)) mods.Add("Ctrl");
        if (IsKeyDown(VirtualKey.Menu)) mods.Add("Alt");
        if (IsKeyDown(VirtualKey.Shift)) mods.Add("Shift");
        if (mods.Count == 0) return null;

        string? keyName = null;
        if (key is >= VirtualKey.A and <= VirtualKey.Z)
            keyName = ((char)('A' + (key - VirtualKey.A))).ToString();
        else if (key is >= VirtualKey.Number0 and <= VirtualKey.Number9)
            keyName = ((char)('0' + (key - VirtualKey.Number0))).ToString();
        else if (key is >= VirtualKey.F1 and <= VirtualKey.F24)
            keyName = $"F{(int)(key - VirtualKey.F1 + 1)}";
        else if (key == VirtualKey.Space)
            keyName = "Space";

        if (string.IsNullOrEmpty(keyName)) return null;
        mods.Add(keyName);
        return string.Join("+", mods);
    }

    private static bool IsKeyDown(VirtualKey vk) =>
        (Microsoft.UI.Input.InputKeyboardSource.GetKeyStateForCurrentThread(vk) & Windows.UI.Core.CoreVirtualKeyStates.Down) != 0;
}
