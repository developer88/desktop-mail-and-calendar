using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace DesktopApps.Core;

public sealed record JumpListTask(
    string Title,
    string Description,
    string Arguments,
    int IconIndex = 0
);

public static class JumpListHelper
{
    public static IReadOnlyList<JumpListTask> GetMailTasks() =>
    [
        new("New Message", "Compose a new email draft", "--compose"),
        new("Inbox", "View your inbox", "--url=https://mail.google.com/mail/u/0/#inbox"),
        new("Starred", "View starred messages", "--url=https://mail.google.com/mail/u/0/#starred"),
        new("Sent", "View sent messages", "--url=https://mail.google.com/mail/u/0/#sent"),
    ];

    public static IReadOnlyList<JumpListTask> GetCalendarTasks() =>
    [
        new("New Event", "Create a new calendar event", "--new-event"),
        new("Go to Today", "View today's schedule", "--url=https://calendar.google.com/calendar/u/0/r/day"),
        new("Day View", "View schedule for the day", "--url=https://calendar.google.com/calendar/u/0/r/day"),
        new("5-Days Week", "View schedule for 5 days", "--url=https://calendar.google.com/calendar/u/0/r/customday"),
        new("Week View", "View schedule for the week", "--url=https://calendar.google.com/calendar/u/0/r/week"),
        new("Tasks", "View your tasks", "--url=https://calendar.google.com/calendar/u/0/r/tasks"),
    ];

    public static IReadOnlyList<JumpListTask> GetTasksForApp(AppKind kind) =>
        kind == AppKind.Calendar ? GetCalendarTasks() : GetMailTasks();

    [SupportedOSPlatform("windows")]
    public static bool ConfigureJumpList(DesktopAppConfig config, string? exePathOverride = null)
    {
        try
        {
            var exePath = exePathOverride ?? Environment.ProcessPath;
            if (string.IsNullOrWhiteSpace(exePath)) return false;

            var tasks = GetTasksForApp(config.Kind);
            return RegisterWin32JumpList(config.AppId, exePath, tasks);
        }
        catch
        {
            return false;
        }
    }

    // Win32 COM definitions for ICustomDestinationList, IObjectCollection, IObjectArray, IShellLinkW, IPropertyStore
    private static readonly Guid CLSID_DestinationList = new("77F10CF0-3DB5-4966-B520-B7C54FD35ED6");
    private static readonly Guid CLSID_EnumerableObjectCollection = new("2D3468C1-36A7-43B6-AC24-D3F02FD9607A");
    private static readonly Guid CLSID_ShellLink = new("00021401-0000-0000-C000-000000000046");
    private static readonly Guid IID_IObjectArray = new("92CA9DCD-5622-4BBA-A805-5E9F541BD8C9");
    private static readonly Guid IID_IPropertyStore = new("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99");
    private static readonly Guid FmtId_Title = new("F29F85E0-4FF9-1068-AB91-08002B27B3D9");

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

    [ComImport]
    [Guid("6332DEBF-87B5-4670-90C0-5E57B408A49E")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ICustomDestinationList
    {
        void SetAppID([MarshalAs(UnmanagedType.LPWStr)] string pszAppID);
        void BeginList(out uint pcMinSlots, in Guid riid, out IntPtr ppv);
        void AppendCategory([MarshalAs(UnmanagedType.LPWStr)] string pszCategory, IntPtr poa);
        void AppendKnownCategory(int category);
        void AddUserTasks(IntPtr poa);
        void CommitList();
        void GetRemovedDestinations(in Guid riid, out IntPtr ppv);
        void DeleteList([MarshalAs(UnmanagedType.LPWStr)] string pszAppID);
        void AbortList();
    }

    [ComImport]
    [Guid("5632B1A4-E38A-400A-928A-D4CD63230295")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IObjectCollection
    {
        void GetCount(out uint pcObjects);
        void GetAt(uint uiIndex, in Guid riid, out IntPtr ppv);
        void AddObject([MarshalAs(UnmanagedType.IUnknown)] object punk);
        void AddFromArray(IntPtr poaSource);
        void RemoveObjectAt(uint uiIndex);
        void Clear();
    }

    [ComImport]
    [Guid("000214F9-0000-0000-C000-000000000046")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellLinkW
    {
        void GetPath(IntPtr pszFile, int cch, IntPtr pfd, uint fFlags);
        void GetIDList(out IntPtr ppidl);
        void SetIDList(IntPtr pidl);
        void GetDescription(IntPtr pszName, int cch);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string pszName);
        void GetWorkingDirectory(IntPtr pszDir, int cch);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string pszDir);
        void GetArguments(IntPtr pszArgs, int cch);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string pszArgs);
        void GetHotkey(out ushort pwHotkey);
        void SetHotkey(ushort wHotkey);
        void GetShowCmd(out int piShowCmd);
        void SetShowCmd(int iShowCmd);
        void GetIconLocation(IntPtr pszIconPath, int cch, out int piIcon);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string pszIconPath, int iIcon);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string pszPathRel, uint dwReserved);
        void Resolve(IntPtr hwnd, uint fFlags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string pszFile);
    }

    [SupportedOSPlatform("windows")]
    private static unsafe bool RegisterWin32JumpList(string aumid, string exePath, IReadOnlyList<JumpListTask> tasks)
    {
        var destType = Type.GetTypeFromCLSID(CLSID_DestinationList);
        var collType = Type.GetTypeFromCLSID(CLSID_EnumerableObjectCollection);
        var linkType = Type.GetTypeFromCLSID(CLSID_ShellLink);
        if (destType is null || collType is null || linkType is null) return false;

        var destList = (ICustomDestinationList?)Activator.CreateInstance(destType);
        var collection = (IObjectCollection?)Activator.CreateInstance(collType);
        if (destList is null || collection is null) return false;

        destList.SetAppID(aumid);
        destList.BeginList(out _, in IID_IObjectArray, out var removedPtr);
        if (removedPtr != IntPtr.Zero) Marshal.Release(removedPtr);

        var pkeyTitle = new PROPERTYKEY { fmtid = FmtId_Title, pid = 2 };

        foreach (var task in tasks)
        {
            var link = (IShellLinkW?)Activator.CreateInstance(linkType);
            if (link is null) continue;

            link.SetPath(exePath);
            link.SetArguments(task.Arguments);
            link.SetDescription(task.Description);
            link.SetIconLocation(exePath, task.IconIndex);

            var unk = Marshal.GetIUnknownForObject(link);
            try
            {
                if (Marshal.QueryInterface(unk, in IID_IPropertyStore, out var storePtr) == 0 && storePtr != IntPtr.Zero)
                {
                    try
                    {
                        var vtbl = *(IntPtr**)storePtr;
                        var setValueFn = (delegate* unmanaged[Stdcall]<IntPtr, PROPERTYKEY*, PropVariantLpWstr*, int>)vtbl[6];
                        var commitFn = (delegate* unmanaged[Stdcall]<IntPtr, int>)vtbl[7];

                        var strPtr = Marshal.StringToCoTaskMemUni(task.Title);
                        try
                        {
                            var pv = new PropVariantLpWstr { vt = 31, pwszVal = strPtr };
                            setValueFn(storePtr, &pkeyTitle, &pv);
                            commitFn(storePtr);
                        }
                        finally
                        {
                            Marshal.FreeCoTaskMem(strPtr);
                        }
                    }
                    finally
                    {
                        Marshal.Release(storePtr);
                    }
                }
            }
            finally
            {
                Marshal.Release(unk);
            }

            collection.AddObject(link);
        }

        var collUnk = Marshal.GetIUnknownForObject(collection);
        try
        {
            if (Marshal.QueryInterface(collUnk, in IID_IObjectArray, out var oaPtr) == 0 && oaPtr != IntPtr.Zero)
            {
                try
                {
                    destList.AddUserTasks(oaPtr);
                    destList.CommitList();
                    return true;
                }
                finally
                {
                    Marshal.Release(oaPtr);
                }
            }
        }
        finally
        {
            Marshal.Release(collUnk);
        }

        return false;
    }
}
