using System;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace DesktopApps.Core;

internal static class SettingsPrivacyPage
{
    public static StackPanel Build(
        SettingsPageChrome chrome,
        DesktopAppConfig config,
        AccountsState state,
        Action onStateChanged)
    {
        var isCalendar = config.Kind == AppKind.Calendar;
        var page = chrome.CreatePageStack(isCalendar
            ? "Control what device hardware and capabilities Calendar can access."
            : "Control what device hardware and capabilities Mail can access.");

        var micToggle = FluentStyles.CreateToggleSwitch(state.PermMic, chrome.IsDark, v =>
        {
            state.PermMic = v;
            AccountsStore.Save(config, state);
        });
        page.Children.Add(chrome.CreateCard("mic", "Microphone",
            isCalendar
                ? "Allow voice calls and meetings inside Calendar to access your microphone."
                : "Allow Desktop Mail to access your microphone for audio and voice calls.",
            micToggle));

        var camToggle = FluentStyles.CreateToggleSwitch(state.PermCamera, chrome.IsDark, v =>
        {
            state.PermCamera = v;
            AccountsStore.Save(config, state);
        });
        page.Children.Add(chrome.CreateCard("camera", "Camera",
            isCalendar
                ? "Allow video calls and meetings inside Calendar to access your camera."
                : "Allow Desktop Mail to access your camera for video calls.",
            camToggle));

        var locToggle = FluentStyles.CreateToggleSwitch(state.PermLocation, chrome.IsDark, v =>
        {
            state.PermLocation = v;
            AccountsStore.Save(config, state);
        });
        page.Children.Add(chrome.CreateCard("location", "Location",
            isCalendar
                ? "Allow Desktop Calendar to access approximate location for event addresses and directions."
                : "Allow Desktop Mail to access approximate location for security alerts and sign-in verification.",
            locToggle));

        var resetBtn = FluentStyles.CreateDangerOutlineButton("Reset stored permissions", chrome.IsDark);
        resetBtn.Margin = new Thickness(0, 10, 0, 0);
        resetBtn.HorizontalAlignment = HorizontalAlignment.Left;
        resetBtn.Click += async (_, _) =>
        {
            state.ResetStoredPermissions();
            AccountsStore.Save(config, state);
            micToggle.IsOn = false;
            camToggle.IsOn = false;
            locToggle.IsOn = false;
            onStateChanged();
            resetBtn.Content = "Permissions reset";
            await Task.Delay(1800);
            resetBtn.Content = "Reset stored permissions";
        };
        page.Children.Add(resetBtn);

        return page;
    }
}
