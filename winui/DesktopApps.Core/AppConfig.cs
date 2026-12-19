using System;
using System.IO;

namespace DesktopApps.Core;

public enum AppKind
{
    Mail,
    Calendar,
}

public sealed record DesktopAppConfig(
    AppKind Kind,
    string Title,
    string InitialUrl,
    double Width,
    double Height,
    double MinWidth,
    double MinHeight,
    bool StartMinimized,
    string UserAgent
)
{
    public const string DefaultEdgeUserAgent =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";

    public static string CompanyName =>
        System.Reflection.CustomAttributeExtensions.GetCustomAttribute<System.Reflection.AssemblyCompanyAttribute>(
            typeof(DesktopAppConfig).Assembly)?.Company
        ?? string.Empty;

    public static string? DeterministicVersionOverride { get; set; }
    public static string? DataDirectoryOverride { get; set; }
    public static bool? DebugPreviewOverride { get; set; }

    public static bool IsDebugPreviewMode =>
        DebugPreviewOverride ?? (
#if DEBUG
            string.IsNullOrWhiteSpace(DataDirectoryOverride)
#else
            false
#endif
        );

    public static void ConfigureDebugPreviewFromArgs(string[] args)
    {
        foreach (var arg in args)
        {
            if (string.Equals(arg.Trim(), "--debug-preview", StringComparison.OrdinalIgnoreCase))
            {
                DebugPreviewOverride = true;
                return;
            }
        }
    }

    public static string GetVersionString()
    {
        if (!string.IsNullOrWhiteSpace(DeterministicVersionOverride))
        {
            return DeterministicVersionOverride!;
        }

        var infoAttr = System.Reflection.CustomAttributeExtensions.GetCustomAttribute<System.Reflection.AssemblyInformationalVersionAttribute>(
            typeof(DesktopAppConfig).Assembly);
        if (!string.IsNullOrWhiteSpace(infoAttr?.InformationalVersion))
        {
            return infoAttr.InformationalVersion.Split('+')[0];
        }

        return typeof(DesktopAppConfig).Assembly.GetName().Version?.ToString(3) ?? "1.0.0-rc5";
    }

    public static DesktopAppConfig ForMail() => new(
        Kind: AppKind.Mail,
        Title: "Desktop Mail",
        InitialUrl: "https://mail.google.com/mail/u/0/",
        Width: 1280,
        Height: 800,
        MinWidth: 800,
        MinHeight: 600,
        StartMinimized: false,
        UserAgent: DefaultEdgeUserAgent
    );

    public static DesktopAppConfig ForCalendar() => new(
        Kind: AppKind.Calendar,
        Title: "Desktop Calendar",
        InitialUrl: "https://calendar.google.com/calendar/u/0/r",
        Width: 1380,
        Height: 920,
        MinWidth: 800,
        MinHeight: 600,
        StartMinimized: false,
        UserAgent: DefaultEdgeUserAgent
    );

    public string AppId => Kind switch
    {
        AppKind.Mail => "com.andrey.desktop-mail",
        AppKind.Calendar => "com.andrey.desktop-calendar",
        _ => throw new ArgumentOutOfRangeException(nameof(Kind))
    };

    public string AutostartRegValue => Kind switch
    {
        AppKind.Mail => "DesktopMail",
        AppKind.Calendar => "DesktopCalendar",
        _ => throw new ArgumentOutOfRangeException(nameof(Kind))
    };

    public string OpenLabel => Kind switch
    {
        AppKind.Mail => "Open Mail",
        AppKind.Calendar => "Open Calendar",
        _ => throw new ArgumentOutOfRangeException(nameof(Kind))
    };

    public string ToastFallbackChannel => Kind switch
    {
        AppKind.Mail => "Inbox",
        AppKind.Calendar => "Calendar",
        _ => throw new ArgumentOutOfRangeException(nameof(Kind))
    };

    public string DefaultAccentHex => Kind switch
    {
        AppKind.Mail => "#ea580c",
        AppKind.Calendar => "#15803d",
        _ => "#ea580c"
    };

    public string PipeName => Kind switch
    {
        AppKind.Mail => "DesktopApps.Mail.SingleInstance",
        AppKind.Calendar => "DesktopApps.Calendar.SingleInstance",
        _ => throw new ArgumentOutOfRangeException(nameof(Kind))
    };

    public string MutexName => Kind switch
    {
        AppKind.Mail => "Local\\DesktopApps_Mail_Mutex",
        AppKind.Calendar => "Local\\DesktopApps_Calendar_Mutex",
        _ => throw new ArgumentOutOfRangeException(nameof(Kind))
    };

    public string DataDirectory
    {
        get
        {
            if (!string.IsNullOrWhiteSpace(DataDirectoryOverride))
            {
                return Path.Combine(DataDirectoryOverride!, AppId);
            }
            var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (string.IsNullOrWhiteSpace(localAppData))
            {
                localAppData = Path.GetTempPath();
            }
            return Path.Combine(localAppData, AppId);
        }
    }

    public const string CurrentTermsVersion = "1";

    public string FirstRunMarkerPath => Path.Combine(DataDirectory, ".first_run_completed");
    public string TermsAcceptedMarkerPath => Path.Combine(DataDirectory, ".terms_accepted");

    public bool IsFirstRun() => !File.Exists(FirstRunMarkerPath);

    public bool HasAcceptedTerms()
    {
        try
        {
            if (!File.Exists(TermsAcceptedMarkerPath))
            {
                return false;
            }
            return string.Equals(File.ReadAllText(TermsAcceptedMarkerPath).Trim(), CurrentTermsVersion, StringComparison.Ordinal);
        }
        catch
        {
            return false;
        }
    }

    public void MarkTermsAccepted()
    {
        Directory.CreateDirectory(DataDirectory);
        File.WriteAllText(TermsAcceptedMarkerPath, CurrentTermsVersion);
        MarkFirstRunCompleted();
    }

    public void MarkFirstRunCompleted()
    {
        Directory.CreateDirectory(DataDirectory);
        File.WriteAllText(FirstRunMarkerPath, "1");
    }
}
