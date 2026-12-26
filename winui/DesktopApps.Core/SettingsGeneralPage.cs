using System;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace DesktopApps.Core;

internal static class SettingsGeneralPage
{
    public static StackPanel Build(
        SettingsPageChrome chrome,
        DesktopAppConfig config,
        AccountsState state,
        Action onStateChanged,
        Func<(bool PrimaryOk, string? PrimaryErr, bool TasksOk, string? TasksErr)>? onApplyHotkeys,
        Action? onFocusParentApp,
        Action<Action>? onRegisterDefaultAppRefresh = null)
    {
        var isCalendar = config.Kind == AppKind.Calendar;
        var page = chrome.CreatePageStack("Application preferences and system integration.");

        page.Children.Add(chrome.CreateGroupLabel(isCalendar ? "Notifications" : "Notifications & Taskbar"));

        var testBtn = FluentStyles.CreateStandardButton("Send test notification", chrome.IsDark, chrome.FgPrimary, minWidth: 154);
        testBtn.Click += async (_, _) =>
        {
            var ok = ToastBridge.ShowNotification(
                config,
                config.Title,
                isCalendar
                    ? "Notifications are working! You will receive alerts for upcoming events."
                    : "Notifications are working! You will receive alerts when new messages arrive.",
                state.ActiveAccount.DisplayLabel,
                onFocusParentApp);

            testBtn.Content = ok ? "Notification sent" : "Notifications disabled in Windows";
            await Task.Delay(3000);
            testBtn.Content = "Send test notification";
        };

        var notifSwitch = FluentStyles.CreateToggleSwitch(state.NotificationsEnabled, chrome.IsDark, enabled =>
        {
            state.NotificationsEnabled = enabled;
            AccountsStore.Save(config, state);
            onStateChanged();
        });

        var notifRight = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 12, VerticalAlignment = VerticalAlignment.Center };
        notifRight.Children.Add(testBtn);
        notifRight.Children.Add(notifSwitch);
        page.Children.Add(chrome.CreateCard("bell", "Desktop Notifications",
            isCalendar
                ? "Allow notifications for upcoming calendar events and reminders."
                : "Allow notifications for incoming emails.",
            notifRight));

        if (!isCalendar)
        {
            var badgeSwitch = FluentStyles.CreateToggleSwitch(state.ShowUnreadBadge, chrome.IsDark, enabled =>
            {
                state.ShowUnreadBadge = enabled;
                AccountsStore.Save(config, state);
                onStateChanged();
            });
            page.Children.Add(chrome.CreateCard("badge", "Taskbar Unread Badge",
                "Show unread email count pill on the taskbar icon.",
                badgeSwitch));
        }

        page.Children.Add(chrome.CreateGroupLabel("Keyboard Shortcuts"));
        page.Children.Add(HotkeyRecorderControl.BuildHotkeyCard(
            chrome, config, state, onApplyHotkeys,
            title: isCalendar ? "Calendar View Shortcut" : "Global Keyboard Shortcut",
            description: isCalendar
                ? "Bring Desktop Calendar to the foreground and switch to Calendar view."
                : "Focus Desktop Mail and open compose from anywhere.",
            defaultShortcut: HotkeyParser.DefaultForApp(config.Kind),
            getCurrentShortcut: () => state.EffectivePrimaryHotkey(config.Kind),
            setShortcut: s => state.GlobalHotkeyShortcut = s,
            getEnabled: () => state.GlobalHotkeyEnabled,
            setEnabled: e => state.GlobalHotkeyEnabled = e,
            isTasksHotkey: false));

        if (isCalendar)
        {
            page.Children.Add(HotkeyRecorderControl.BuildHotkeyCard(
                chrome, config, state, onApplyHotkeys,
                title: "Tasks View Shortcut",
                description: "Bring Desktop Calendar to the foreground and switch to Tasks view.",
                defaultShortcut: HotkeyParser.DefaultCalendarTasksHotkey,
                getCurrentShortcut: () => state.EffectiveTasksHotkey(),
                setShortcut: s => state.TasksHotkeyShortcut = s,
                getEnabled: () => state.TasksHotkeyEnabled,
                setEnabled: e => state.TasksHotkeyEnabled = e,
                isTasksHotkey: true));
        }

        page.Children.Add(chrome.CreateGroupLabel("System Integration"));
        var autostartOn = SettingsWindow.DeterministicAutostartOverride
            ?? (OperatingSystem.IsWindows() && AutostartAndAssociationHelper.IsAutostartEnabled(config));
        var autostartSwitch = FluentStyles.CreateToggleSwitch(autostartOn, chrome.IsDark, enabled =>
        {
            if (OperatingSystem.IsWindows())
            {
                AutostartAndAssociationHelper.SetAutostartEnabled(config, enabled);
            }
        });
        page.Children.Add(chrome.CreateCard("login", "Open at login",
            $"Start {config.Title} automatically when you sign into Windows.",
            autostartSwitch));

        var isAssociating = false;

        static bool CheckIsDefaultApp(DesktopAppConfig cfg)
        {
            if (SettingsWindow.DeterministicIsDefaultAppOverride.HasValue)
            {
                return SettingsWindow.DeterministicIsDefaultAppOverride.Value;
            }

            return OperatingSystem.IsWindows() && AumidAndProtocolRegistrar.GetAssociationStatus(cfg).IsDefaultForAll;
        }

        static void ApplyDefaultAppButtonState(Button targetBtn, bool isDefault)
        {
            if (isDefault)
            {
                FluentStyles.SetButtonText(targetBtn, "Default \u2713");
                targetBtn.IsEnabled = false;
            }
            else
            {
                FluentStyles.SetButtonText(targetBtn, "Set as Default");
                targetBtn.IsEnabled = true;
            }
        }

        async Task RunAutoAssociateAsync(Button targetBtn)
        {
            isAssociating = true;
            try
            {
                targetBtn.IsEnabled = false;
                FluentStyles.SetButtonText(targetBtn, "Registering...");
                var ok = OperatingSystem.IsWindows() && AumidAndProtocolRegistrar.RegisterProtocolAssociations(config);
                if (!ok)
                {
                    FluentStyles.SetButtonText(targetBtn, "Registration Failed");
                    await Task.Delay(2500);
                }
                else
                {
                    var isDefault = CheckIsDefaultApp(config);
                    if (isDefault)
                    {
                        ApplyDefaultAppButtonState(targetBtn, true);
                        return;
                    }

                    FluentStyles.SetButtonText(targetBtn, "Confirm in Windows Settings");
                    AutostartAndAssociationHelper.OpenWindowsDefaultAppsSettings(config);
                    await Task.Delay(2500);
                }

                ApplyDefaultAppButtonState(targetBtn, CheckIsDefaultApp(config));
            }
            finally
            {
                isAssociating = false;
            }
        }

        var defaultAppBtn = FluentStyles.CreateStandardButton("Set as Default", chrome.IsDark, chrome.FgPrimary);
        ApplyDefaultAppButtonState(defaultAppBtn, CheckIsDefaultApp(config));
        defaultAppBtn.Click += async (_, _) => await RunAutoAssociateAsync(defaultAppBtn);
        onRegisterDefaultAppRefresh?.Invoke(() =>
        {
            if (!isAssociating)
            {
                ApplyDefaultAppButtonState(defaultAppBtn, CheckIsDefaultApp(config));
            }
        });
        page.Children.Add(chrome.CreateCard("link",
            isCalendar ? "Default Calendar App" : "Default Email App",
            isCalendar
                ? "Register Desktop Calendar for .ics, webcal://, and webcals://. Windows Settings will open if confirmation is needed."
                : "Register Desktop Mail for mailto: links. Windows Settings will open if confirmation is needed.",
            defaultAppBtn));

        return page;
    }
}
