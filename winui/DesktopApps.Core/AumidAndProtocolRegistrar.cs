using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using Microsoft.Win32;

namespace DesktopApps.Core;

public sealed record AssociationStatus(
    bool IsRegistered,
    bool IsDefaultForAll,
    System.Collections.Generic.IReadOnlyList<string> UnassignedTargets);

[SupportedOSPlatform("windows")]
public static partial class AumidAndProtocolRegistrar
{
    [LibraryImport("shell32.dll", SetLastError = true, StringMarshalling = StringMarshalling.Utf16)]
    private static partial int SetCurrentProcessExplicitAppUserModelID(string appID);

    [LibraryImport("shell32.dll", SetLastError = true)]
    private static partial int SHGetPropertyStoreForWindow(IntPtr hwnd, in Guid riid, out IntPtr ppv);

    [LibraryImport("shell32.dll")]
    private static partial void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);

    private const int SHCNE_ASSOCCHANGED = 0x08000000;
    private const uint SHCNF_IDLIST = 0x0000;

    [StructLayout(LayoutKind.Sequential)]
    private struct PROPERTYKEY
    {
        public Guid fmtid;
        public uint pid;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct PropVariantLpWstr
    {
        public ushort vt;
        public ushort wReserved1;
        public ushort wReserved2;
        public ushort wReserved3;
        public IntPtr pwszVal;
        public IntPtr pad;
    }

    private static readonly Guid IID_IPropertyStore = new("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99");
    private static readonly Guid AppUserModelFmtId = new("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");

    public static string InitializeAumidAndWindowProperties(DesktopAppConfig config, IntPtr hwnd)
    {
        var logoPngPath = BrandAssets.EnsureAppLogoPng(config, 128);
        var appPngPath = Path.Combine(config.DataDirectory, "app.png");
        var iconPath = File.Exists(appPngPath) ? appPngPath : logoPngPath;

        try
        {
            SetCurrentProcessExplicitAppUserModelID(config.AppId);
        }
        catch { }

        // Register HKCU\Software\Classes\AppUserModelId\<aumid> so Windows 11 ToastNotificationManager works in unpackaged apps
        try
        {
            using var key = Registry.CurrentUser.CreateSubKey($@"Software\Classes\AppUserModelId\{config.AppId}", writable: true);
            if (key is not null)
            {
                key.SetValue("DisplayName", config.Title, RegistryValueKind.String);
                key.SetValue("ShowInSettings", 1, RegistryValueKind.DWord);
                key.SetValue("IconUri", iconPath, RegistryValueKind.String);
                key.SetValue("IconPath", iconPath, RegistryValueKind.String);
                key.SetValue("IconBackgroundColor", "0", RegistryValueKind.String);
            }
        }
        catch { }

        // Stamp window IPropertyStore (intentionally omitting PKEY_APP_USER_MODEL_RELAUNCH_ICON_RESOURCE per AGENTS.md Rule 5!)
        if (hwnd != IntPtr.Zero)
        {
            SetWindowPropertyStore(hwnd, config.AppId, config.Title);
        }

        return iconPath;
    }

    private static unsafe void SetWindowPropertyStore(IntPtr hwnd, string appId, string displayName)
    {
        try
        {
            if (SHGetPropertyStoreForWindow(hwnd, in IID_IPropertyStore, out var storePtr) != 0 || storePtr == IntPtr.Zero)
            {
                return;
            }

            try
            {
                var vtbl = *(IntPtr**)storePtr;
                // IUnknown (0,1,2), GetCount(3), GetAt(4), GetValue(5), SetValue(6), Commit(7)
                var setValueFn = (delegate* unmanaged[Stdcall]<IntPtr, PROPERTYKEY*, PropVariantLpWstr*, int>)vtbl[6];
                var commitFn = (delegate* unmanaged[Stdcall]<IntPtr, int>)vtbl[7];

                SetStringProp(storePtr, setValueFn, new PROPERTYKEY { fmtid = AppUserModelFmtId, pid = 5 }, appId);
                SetStringProp(storePtr, setValueFn, new PROPERTYKEY { fmtid = AppUserModelFmtId, pid = 4 }, displayName);

                var exePath = Environment.ProcessPath;
                if (!string.IsNullOrWhiteSpace(exePath))
                {
                    SetStringProp(storePtr, setValueFn, new PROPERTYKEY { fmtid = AppUserModelFmtId, pid = 2 }, exePath);
                }

                commitFn(storePtr);
            }
            finally
            {
                Marshal.Release(storePtr);
            }
        }
        catch { }
    }

    private static unsafe void SetStringProp(
        IntPtr storePtr,
        delegate* unmanaged[Stdcall]<IntPtr, PROPERTYKEY*, PropVariantLpWstr*, int> setValueFn,
        PROPERTYKEY key,
        string value)
    {
        var strPtr = Marshal.StringToCoTaskMemUni(value);
        try
        {
            var pv = new PropVariantLpWstr
            {
                vt = 31, // VT_LPWSTR
                pwszVal = strPtr,
            };
            setValueFn(storePtr, &key, &pv);
        }
        finally
        {
            Marshal.FreeCoTaskMem(strPtr);
        }
    }

    /// <summary>
    /// Registers Windows 11 Default Apps, Capabilities, URL protocols, and file associations in HKCU.
    /// </summary>
    public static bool RegisterProtocolAssociations(DesktopAppConfig config) =>
        RegisterProtocolAssociations(config, exePathOverride: null, hiveOverride: null);

    public static bool RegisterProtocolAssociations(
        DesktopAppConfig config,
        string? exePathOverride,
        RegistryKey? hiveOverride)
    {
        try
        {
            var exePath = exePathOverride ?? Environment.ProcessPath;
            if (string.IsNullOrWhiteSpace(exePath)) return false;

            var root = hiveOverride ?? Registry.CurrentUser;
            var iconStr = $"\"{exePath}\",0";
            var openCmd = $"\"{exePath}\" \"%1\"";

            if (config.Kind == AppKind.Mail)
            {
                const string capPath = @"Software\DesktopMail\Capabilities";
                using (var cap = root.CreateSubKey(capPath, true))
                {
                    cap?.SetValue("ApplicationName", "Desktop Mail", RegistryValueKind.String);
                    cap?.SetValue("ApplicationDescription", "Independent Windows 11 Desktop Client for Mail", RegistryValueKind.String);
                    cap?.SetValue("ApplicationIcon", iconStr, RegistryValueKind.String);
                }
                using (var urlAssoc = root.CreateSubKey($@"{capPath}\URLAssociations", true))
                {
                    urlAssoc?.SetValue("mailto", "DesktopMail.Url.mailto", RegistryValueKind.String);
                }
                using (var regApps = root.CreateSubKey(@"Software\RegisteredApplications", true))
                {
                    regApps?.SetValue("Desktop Mail", capPath, RegistryValueKind.String);
                    regApps?.SetValue("DesktopMail", capPath, RegistryValueKind.String);
                }
                RegisterProgId(root, "DesktopMail.Url.mailto", "URL:MailTo Protocol", isUrlProtocol: true, config.AppId, "Desktop Mail", iconStr, openCmd);
                EnsureUrlProtocolFallback(root, "mailto", "URL:MailTo Protocol", "DesktopMail.Url.mailto", iconStr, openCmd);

                using (var client = root.CreateSubKey(@"Software\Clients\Mail\Desktop Mail", true))
                {
                    client?.SetValue(null, "Desktop Mail", RegistryValueKind.String);
                    client?.SetValue("Capabilities", capPath, RegistryValueKind.String);
                }
                using (var clientIcon = root.CreateSubKey(@"Software\Clients\Mail\Desktop Mail\DefaultIcon", true))
                {
                    clientIcon?.SetValue(null, iconStr, RegistryValueKind.String);
                }
                using (var clientCmd = root.CreateSubKey(@"Software\Clients\Mail\Desktop Mail\shell\open\command", true))
                {
                    clientCmd?.SetValue(null, openCmd, RegistryValueKind.String);
                }
            }
            else
            {
                const string capPath = @"Software\DesktopCalendar\Capabilities";
                using (var cap = root.CreateSubKey(capPath, true))
                {
                    cap?.SetValue("ApplicationName", "Desktop Calendar", RegistryValueKind.String);
                    cap?.SetValue("ApplicationDescription", "Independent Windows 11 Desktop Client for Calendar", RegistryValueKind.String);
                    cap?.SetValue("ApplicationIcon", iconStr, RegistryValueKind.String);
                }
                using (var urlAssoc = root.CreateSubKey($@"{capPath}\URLAssociations", true))
                {
                    urlAssoc?.SetValue("webcal", "DesktopCalendar.Url.webcal", RegistryValueKind.String);
                    urlAssoc?.SetValue("webcals", "DesktopCalendar.Url.webcal", RegistryValueKind.String);
                }
                using (var fileAssoc = root.CreateSubKey($@"{capPath}\FileAssociations", true))
                {
                    fileAssoc?.SetValue(".ics", "DesktopCalendar.Assoc.ics", RegistryValueKind.String);
                }
                using (var regApps = root.CreateSubKey(@"Software\RegisteredApplications", true))
                {
                    regApps?.SetValue("Desktop Calendar", capPath, RegistryValueKind.String);
                    regApps?.SetValue("DesktopCalendar", capPath, RegistryValueKind.String);
                }
                RegisterProgId(root, "DesktopCalendar.Url.webcal", "URL:WebCal Protocol", isUrlProtocol: true, config.AppId, "Desktop Calendar", iconStr, openCmd);
                RegisterProgId(root, "DesktopCalendar.Assoc.ics", "iCalendar File", isUrlProtocol: false, config.AppId, "Desktop Calendar", iconStr, openCmd);
                EnsureUrlProtocolFallback(root, "webcal", "URL:WebCal Protocol", "DesktopCalendar.Url.webcal", iconStr, openCmd);
                EnsureUrlProtocolFallback(root, "webcals", "URL:WebCals Protocol", "DesktopCalendar.Url.webcal", iconStr, openCmd);

                using (var icsClass = root.CreateSubKey(@"Software\Classes\.ics", true))
                {
                    if (icsClass is not null)
                    {
                        var currentDefault = icsClass.GetValue(null) as string;
                        if (string.IsNullOrWhiteSpace(currentDefault) ||
                            string.Equals(currentDefault, "DesktopCalendar.Assoc.ics", StringComparison.OrdinalIgnoreCase))
                        {
                            icsClass.SetValue(null, "DesktopCalendar.Assoc.ics", RegistryValueKind.String);
                        }
                        icsClass.SetValue("Content Type", "text/calendar", RegistryValueKind.String);
                        icsClass.SetValue("PerceivedType", "text", RegistryValueKind.String);
                    }
                }

                using (var icsOpenWith = root.CreateSubKey(@"Software\Classes\.ics\OpenWithProgids", true))
                {
                    icsOpenWith?.SetValue("DesktopCalendar.Assoc.ics", string.Empty, RegistryValueKind.String);
                }
            }

            if (hiveOverride is null)
            {
                SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, IntPtr.Zero, IntPtr.Zero);
            }
            return true;
        }
        catch
        {
            return false;
        }
    }

    public static AssociationStatus GetAssociationStatus(DesktopAppConfig config, RegistryKey? hiveOverride = null)
    {
        var root = hiveOverride ?? Registry.CurrentUser;
        var unassigned = new System.Collections.Generic.List<string>();
        bool registered;

        if (config.Kind == AppKind.Mail)
        {
            using var cap = root.OpenSubKey(@"Software\DesktopMail\Capabilities", writable: false);
            registered = cap is not null;

            if (!IsUrlAssociationOwned(root, "mailto", "DesktopMail.Url.mailto"))
            {
                unassigned.Add("mailto:");
            }
        }
        else
        {
            using var cap = root.OpenSubKey(@"Software\DesktopCalendar\Capabilities", writable: false);
            registered = cap is not null;

            if (!IsFileExtensionOwned(root, ".ics", "DesktopCalendar.Assoc.ics"))
            {
                unassigned.Add(".ics");
            }
            if (!IsUrlAssociationOwned(root, "webcal", "DesktopCalendar.Url.webcal"))
            {
                unassigned.Add("webcal://");
            }
            if (!IsUrlAssociationOwned(root, "webcals", "DesktopCalendar.Url.webcal"))
            {
                unassigned.Add("webcals://");
            }
        }

        return new AssociationStatus(registered, registered && unassigned.Count == 0, unassigned);
    }

    private static bool IsFileExtensionOwned(RegistryKey root, string ext, string expectedProgId)
    {
        var userProgId = ReadUserChoiceProgId(root, $@"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\{ext}");
        if (!string.IsNullOrWhiteSpace(userProgId))
        {
            return string.Equals(userProgId, expectedProgId, StringComparison.OrdinalIgnoreCase);
        }

        using var cls = root.OpenSubKey($@"Software\Classes\{ext}", writable: false);
        var defaultProgId = cls?.GetValue(null) as string;
        return string.Equals(defaultProgId, expectedProgId, StringComparison.OrdinalIgnoreCase);
    }

    private static bool IsUrlAssociationOwned(RegistryKey root, string scheme, string expectedProgId)
    {
        var userProgId = ReadUserChoiceProgId(root, $@"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\{scheme}");
        if (!string.IsNullOrWhiteSpace(userProgId))
        {
            return string.Equals(userProgId, expectedProgId, StringComparison.OrdinalIgnoreCase);
        }

        using var cmd = root.OpenSubKey($@"Software\Classes\{scheme}\shell\open\command", writable: false);
        var cmdVal = cmd?.GetValue(null) as string;
        if (string.IsNullOrWhiteSpace(cmdVal)) return false;

        using var progIdCmd = root.OpenSubKey($@"Software\Classes\{expectedProgId}\shell\open\command", writable: false);
        var expectedCmd = progIdCmd?.GetValue(null) as string;
        return !string.IsNullOrWhiteSpace(expectedCmd) &&
               string.Equals(cmdVal, expectedCmd, StringComparison.OrdinalIgnoreCase);
    }

    private static string? ReadUserChoiceProgId(RegistryKey root, string basePath)
    {
        // Windows 11 24H2+ writes UserChoiceLatest\ProgId alongside or instead of UserChoice\ProgId
        using var latest = root.OpenSubKey($@"{basePath}\UserChoiceLatest\ProgId", writable: false)
            ?? root.OpenSubKey($@"{basePath}\UserChoiceLatest", writable: false);
        var latestProgId = latest?.GetValue("ProgId") as string;
        if (!string.IsNullOrWhiteSpace(latestProgId)) return latestProgId;

        using var legacy = root.OpenSubKey($@"{basePath}\UserChoice", writable: false);
        return legacy?.GetValue("ProgId") as string;
    }

    private static void EnsureUrlProtocolFallback(
        RegistryKey root,
        string scheme,
        string description,
        string expectedProgId,
        string iconStr,
        string openCmd)
    {
        using var existingCmd = root.OpenSubKey($@"Software\Classes\{scheme}\shell\open\command", writable: false);
        var existingVal = existingCmd?.GetValue(null) as string;
        if (!string.IsNullOrWhiteSpace(existingVal) &&
            !string.Equals(existingVal, openCmd, StringComparison.OrdinalIgnoreCase) &&
            !existingVal.Contains(expectedProgId, StringComparison.OrdinalIgnoreCase))
        {
            // Keep existing explicit HKCU protocol handler intact
            return;
        }

        using var cls = root.CreateSubKey($@"Software\Classes\{scheme}", true);
        cls?.SetValue(null, description, RegistryValueKind.String);
        cls?.SetValue("URL Protocol", string.Empty, RegistryValueKind.String);

        using var icon = root.CreateSubKey($@"Software\Classes\{scheme}\DefaultIcon", true);
        icon?.SetValue(null, iconStr, RegistryValueKind.String);

        using var cmd = root.CreateSubKey($@"Software\Classes\{scheme}\shell\open\command", true);
        cmd?.SetValue(null, openCmd, RegistryValueKind.String);
    }

    private static void RegisterProgId(
        RegistryKey root,
        string progId,
        string description,
        bool isUrlProtocol,
        string aumid,
        string appName,
        string iconStr,
        string openCmd)
    {
        var basePath = $@"Software\Classes\{progId}";
        using (var cls = root.CreateSubKey(basePath, true))
        {
            cls?.SetValue(null, description, RegistryValueKind.String);
            cls?.SetValue("FriendlyTypeName", description, RegistryValueKind.String);
            cls?.SetValue("AppUserModelId", aumid, RegistryValueKind.String);
            if (isUrlProtocol)
            {
                cls?.SetValue("URL Protocol", string.Empty, RegistryValueKind.String);
            }
        }
        using (var app = root.CreateSubKey($@"{basePath}\Application", true))
        {
            app?.SetValue("ApplicationName", appName, RegistryValueKind.String);
            app?.SetValue("ApplicationCompany", "Andrey Eremin", RegistryValueKind.String);
            app?.SetValue("ApplicationIcon", iconStr, RegistryValueKind.String);
            app?.SetValue("AppUserModelId", aumid, RegistryValueKind.String);
        }
        using (var icon = root.CreateSubKey($@"{basePath}\DefaultIcon", true))
        {
            icon?.SetValue(null, iconStr, RegistryValueKind.String);
        }
        using (var cmd = root.CreateSubKey($@"{basePath}\shell\open\command", true))
        {
            cmd?.SetValue(null, openCmd, RegistryValueKind.String);
        }
    }
}
