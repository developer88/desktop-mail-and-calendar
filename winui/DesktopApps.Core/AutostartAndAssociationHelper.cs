using System;
using System.Diagnostics;
using System.Runtime.Versioning;
using Microsoft.Win32;

namespace DesktopApps.Core;

public static class AutostartAndAssociationHelper
{
    private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";

    [SupportedOSPlatform("windows")]
    public static bool IsAutostartEnabled(DesktopAppConfig config)
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKeyPath, writable: false);
            return key?.GetValue(config.AutostartRegValue) is string val && !string.IsNullOrWhiteSpace(val);
        }
        catch
        {
            return false;
        }
    }

    [SupportedOSPlatform("windows")]
    public static bool SetAutostartEnabled(DesktopAppConfig config, bool enabled)
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKeyPath, writable: true)
                ?? Registry.CurrentUser.CreateSubKey(RunKeyPath, writable: true);
            if (key is null) return false;

            if (enabled)
            {
                var exePath = Environment.ProcessPath;
                if (string.IsNullOrWhiteSpace(exePath)) return false;
                key.SetValue(config.AutostartRegValue, $"\"{exePath}\" --minimized");
            }
            else
            {
                key.DeleteValue(config.AutostartRegValue, throwOnMissingValue: false);
            }

            return true;
        }
        catch
        {
            return false;
        }
    }

    public static void OpenWindowsDefaultAppsSettings()
    {
        try
        {
            Process.Start(new ProcessStartInfo("ms-settings:defaultapps")
            {
                UseShellExecute = true,
            });
        }
        catch
        {
            // Ignore if shell cannot launch settings
        }
    }

    public static void OpenExternalUrl(string rawUrl)
    {
        var target = NavigationPolicy.GetExternalBrowserTarget(rawUrl);
        if (!NavigationPolicy.TryValidateExternalUrl(target, out var validUri) || validUri is null)
        {
            return;
        }

        try
        {
            Process.Start(new ProcessStartInfo(validUri.AbsoluteUri)
            {
                UseShellExecute = true,
            });
        }
        catch
        {
            // Ignore shell launch failures
        }
    }
}
