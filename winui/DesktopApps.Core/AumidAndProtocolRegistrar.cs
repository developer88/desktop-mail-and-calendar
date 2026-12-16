using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using Microsoft.Win32;

namespace DesktopApps.Core;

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
    public static bool RegisterProtocolAssociations(DesktopAppConfig config)
    {
        try
        {
            var exePath = Environment.ProcessPath;
            if (string.IsNullOrWhiteSpace(exePath)) return false;

            var iconStr = $"\"{exePath}\",0";
            var openCmd = $"\"{exePath}\" \"%1\"";

            if (config.Kind == AppKind.Mail)
            {
                const string capPath = @"Software\DesktopMail\Capabilities";
                using (var cap = Registry.CurrentUser.CreateSubKey(capPath, true))
                {
                    cap?.SetValue("ApplicationName", "Desktop Mail", RegistryValueKind.String);
                    cap?.SetValue("ApplicationDescription", "Independent Windows 11 Desktop Client for Mail", RegistryValueKind.String);
                    cap?.SetValue("ApplicationIcon", iconStr, RegistryValueKind.String);
                }
                using (var urlAssoc = Registry.CurrentUser.CreateSubKey($@"{capPath}\URLAssociations", true))
                {
                    urlAssoc?.SetValue("mailto", "DesktopMail.Url.mailto", RegistryValueKind.String);
                }
                using (var regApps = Registry.CurrentUser.CreateSubKey(@"Software\RegisteredApplications", true))
                {
                    regApps?.SetValue("Desktop Mail", capPath, RegistryValueKind.String);
                    regApps?.SetValue("DesktopMail", capPath, RegistryValueKind.String);
                }
                RegisterProgId("DesktopMail.Url.mailto", "URL:MailTo Protocol", isUrlProtocol: true, config.AppId, "Desktop Mail", iconStr, openCmd);

                using (var client = Registry.CurrentUser.CreateSubKey(@"Software\Clients\Mail\Desktop Mail", true))
                {
                    client?.SetValue(null, "Desktop Mail", RegistryValueKind.String);
                    client?.SetValue("Capabilities", capPath, RegistryValueKind.String);
                }
                using (var clientIcon = Registry.CurrentUser.CreateSubKey(@"Software\Clients\Mail\Desktop Mail\DefaultIcon", true))
                {
                    clientIcon?.SetValue(null, iconStr, RegistryValueKind.String);
                }
                using (var clientCmd = Registry.CurrentUser.CreateSubKey(@"Software\Clients\Mail\Desktop Mail\shell\open\command", true))
                {
                    clientCmd?.SetValue(null, openCmd, RegistryValueKind.String);
                }
            }
            else
            {
                const string capPath = @"Software\DesktopCalendar\Capabilities";
                using (var cap = Registry.CurrentUser.CreateSubKey(capPath, true))
                {
                    cap?.SetValue("ApplicationName", "Desktop Calendar", RegistryValueKind.String);
                    cap?.SetValue("ApplicationDescription", "Independent Windows 11 Desktop Client for Calendar", RegistryValueKind.String);
                    cap?.SetValue("ApplicationIcon", iconStr, RegistryValueKind.String);
                }
                using (var urlAssoc = Registry.CurrentUser.CreateSubKey($@"{capPath}\URLAssociations", true))
                {
                    urlAssoc?.SetValue("webcal", "DesktopCalendar.Url.webcal", RegistryValueKind.String);
                    urlAssoc?.SetValue("webcals", "DesktopCalendar.Url.webcal", RegistryValueKind.String);
                }
                using (var fileAssoc = Registry.CurrentUser.CreateSubKey($@"{capPath}\FileAssociations", true))
                {
                    fileAssoc?.SetValue(".ics", "DesktopCalendar.Assoc.ics", RegistryValueKind.String);
                }
                using (var regApps = Registry.CurrentUser.CreateSubKey(@"Software\RegisteredApplications", true))
                {
                    regApps?.SetValue("Desktop Calendar", capPath, RegistryValueKind.String);
                    regApps?.SetValue("DesktopCalendar", capPath, RegistryValueKind.String);
                }
                RegisterProgId("DesktopCalendar.Url.webcal", "URL:WebCal Protocol", isUrlProtocol: true, config.AppId, "Desktop Calendar", iconStr, openCmd);
                RegisterProgId("DesktopCalendar.Assoc.ics", "iCalendar File", isUrlProtocol: false, config.AppId, "Desktop Calendar", iconStr, openCmd);

                using (var icsOpenWith = Registry.CurrentUser.CreateSubKey(@"Software\Classes\.ics\OpenWithProgids", true))
                {
                    icsOpenWith?.SetValue("DesktopCalendar.Assoc.ics", string.Empty, RegistryValueKind.String);
                }
            }

            SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, IntPtr.Zero, IntPtr.Zero);
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static void RegisterProgId(
        string progId,
        string description,
        bool isUrlProtocol,
        string aumid,
        string appName,
        string iconStr,
        string openCmd)
    {
        var basePath = $@"Software\Classes\{progId}";
        using (var cls = Registry.CurrentUser.CreateSubKey(basePath, true))
        {
            cls?.SetValue(null, description, RegistryValueKind.String);
            cls?.SetValue("FriendlyTypeName", description, RegistryValueKind.String);
            cls?.SetValue("AppUserModelId", aumid, RegistryValueKind.String);
            if (isUrlProtocol)
            {
                cls?.SetValue("URL Protocol", string.Empty, RegistryValueKind.String);
            }
        }
        using (var app = Registry.CurrentUser.CreateSubKey($@"{basePath}\Application", true))
        {
            app?.SetValue("ApplicationName", appName, RegistryValueKind.String);
            app?.SetValue("ApplicationCompany", "Andrey Eremin", RegistryValueKind.String);
            app?.SetValue("ApplicationIcon", iconStr, RegistryValueKind.String);
            app?.SetValue("AppUserModelId", aumid, RegistryValueKind.String);
        }
        using (var icon = Registry.CurrentUser.CreateSubKey($@"{basePath}\DefaultIcon", true))
        {
            icon?.SetValue(null, iconStr, RegistryValueKind.String);
        }
        using (var cmd = Registry.CurrentUser.CreateSubKey($@"{basePath}\shell\open\command", true))
        {
            cmd?.SetValue(null, openCmd, RegistryValueKind.String);
        }
    }
}
