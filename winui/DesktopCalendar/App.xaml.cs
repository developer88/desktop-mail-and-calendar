using System;
using DesktopApps.Core;
using Microsoft.UI.Xaml;

namespace DesktopCalendar;

public partial class App : Application
{
    private Window? _window;
    private SingleInstanceManager? _singleInstance;

    public App()
    {
        InitializeComponent();
        UnhandledException += (_, e) =>
            CrashLogger.LogException(DesktopAppConfig.ForCalendar(), "WinUI.UnhandledException", e.Exception, e.Message);
    }

#if DEBUG
    protected override async void OnLaunched(LaunchActivatedEventArgs args)
    {
        var cmdArgs = Environment.GetCommandLineArgs();
        DesktopAppConfig.ConfigureDebugPreviewFromArgs(cmdArgs);
        var config = DesktopAppConfig.ForCalendar();

        if (ScreenshotHarness.TryGetOutputDirectory(cmdArgs, out var shotDir))
        {
            await ScreenshotHarness.RunCaptureSuiteAsync(config, shotDir);
            return;
        }
#else
    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        var cmdArgs = Environment.GetCommandLineArgs();
        DesktopAppConfig.ConfigureDebugPreviewFromArgs(cmdArgs);
        var config = DesktopAppConfig.ForCalendar();
#endif

        _singleInstance = SingleInstanceManager.TryAcquire(config, cmdArgs);

        if (!_singleInstance.IsPrimary)
        {
            _singleInstance.Dispose();
            Exit();
            return;
        }

        _singleInstance.StartListening();
        _window = new MainWindow(config, _singleInstance, cmdArgs);
        _window.Activate();
    }
}
