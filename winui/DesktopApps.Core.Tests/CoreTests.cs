using System;
using DesktopApps.Core;
using Xunit;

namespace DesktopApps.Core.Tests;

public class CoreTests
{
    [Fact]
    public void AppConfig_MailDefaults_AreValid()
    {
        var cfg = DesktopAppConfig.ForMail();
        Assert.Equal(AppKind.Mail, cfg.Kind);
        Assert.Equal("Desktop Mail", cfg.Title);
        Assert.StartsWith("https://mail.google.com", cfg.InitialUrl);
        Assert.Equal("com.andrey.desktop-mail", cfg.AppId);
        Assert.Equal("DesktopMail", cfg.AutostartRegValue);
        Assert.Equal("#ea580c", cfg.DefaultAccentHex);
    }

    [Fact]
    public void AppConfig_CalendarDefaults_AreValid()
    {
        var cfg = DesktopAppConfig.ForCalendar();
        Assert.Equal(AppKind.Calendar, cfg.Kind);
        Assert.Equal("Desktop Calendar", cfg.Title);
        Assert.StartsWith("https://calendar.google.com", cfg.InitialUrl);
        Assert.Equal("com.andrey.desktop-calendar", cfg.AppId);
        Assert.Equal("DesktopCalendar", cfg.AutostartRegValue);
        Assert.Equal("#15803d", cfg.DefaultAccentHex);
    }

    [Theory]
    [InlineData("mail.google.com", AppKind.Mail, UrlCategory.InApp)]
    [InlineData("calendar.google.com", AppKind.Calendar, UrlCategory.InApp)]
    [InlineData("accounts.google.com", AppKind.Mail, UrlCategory.Auth)]
    [InlineData("myaccount.google.com", AppKind.Calendar, UrlCategory.Auth)]
    [InlineData("example.com", AppKind.Mail, UrlCategory.External)]
    public void NavigationPolicy_ClassifiesUrls(string host, AppKind kind, UrlCategory expected)
    {
        var cat = NavigationPolicy.ClassifyUrl($"https://{host}/test", kind);
        Assert.Equal(expected, cat);
    }

    [Fact]
    public void NavigationPolicy_UnwrapsGoogleRedirector()
    {
        var target = NavigationPolicy.GetExternalBrowserTarget("https://www.google.com/url?q=https://example.org/page");
        Assert.Equal("https://example.org/page", target);
    }

    [Fact]
    public void ProtocolHandler_ParsesMailtoAndCliFlags()
    {
        var data = ProtocolHandler.ParseMailtoUrl("mailto:alice@example.com?subject=Hello%20World&body=Test");
        Assert.NotNull(data);
        Assert.Equal("alice@example.com", data!.To);
        Assert.Equal("Hello World", data.Subject);
        Assert.Equal("Test", data.Body);

        var composeUrl = ProtocolHandler.ToMailComposeUrl(data);
        Assert.StartsWith("https://mail.google.com/mail/?view=cm&fs=1&tf=1", composeUrl);
        Assert.Contains("to=alice%40example.com", composeUrl);

        Assert.Equal(
            "https://mail.google.com/mail/u/0/#inbox?compose=new",
            ProtocolHandler.ResolveActivationUrl(["desktop-mail.exe", "--compose"], AppKind.Mail));
        Assert.Equal(
            "https://calendar.google.com/calendar/u/0/r/tasks",
            ProtocolHandler.ResolveActivationUrl(["desktop-calendar.exe", "--tasks"], AppKind.Calendar));
    }

    [Fact]
    public void ProtocolHandler_ParsesSingleEventIcs()
    {
        const string ics = """
            BEGIN:VCALENDAR
            VERSION:2.0
            BEGIN:VEVENT
            SUMMARY:Team Sync
            DTSTART:20261213T100000Z
            DTEND:20261213T110000Z
            LOCATION:Room 101
            END:VEVENT
            END:VCALENDAR
            """;

        var ev = ProtocolHandler.ParseIcsContent(ics);
        Assert.NotNull(ev);
        Assert.Equal("Team Sync", ev!.Summary);
        var url = ProtocolHandler.ToCalendarEventUrl(ev);
        Assert.Contains("eventedit?", url);
        Assert.Contains("text=Team%20Sync", url);
    }

    [Fact]
    public void ProtocolHandler_ConvertsWebcalToSubscribeUrl()
    {
        var sub = ProtocolHandler.ToCalendarSubscribeUrl("webcals://example.com/cal.ics");
        Assert.StartsWith("https://calendar.google.com/calendar/u/0/r/settings/addcalendar?cid=", sub);
        Assert.Contains("https%3A%2F%2Fexample.com%2Fcal.ics", sub);
    }

    [Theory]
    [InlineData("Inbox (66) - user@gmail.com - Desktop Mail", 66u)]
    [InlineData("(1,234) Inbox", 1234u)]
    [InlineData("Inbox (99+)", 99u)]
    [InlineData("Inbox (1.5k)", 1500u)]
    [InlineData("Inbox", null)]
    public void ThemeAndBadgeHelper_ParsesUnreadCounts(string title, uint? expected)
    {
        Assert.Equal(expected, ThemeAndBadgeHelper.ParseUnreadCountFromTitle(title));
    }

    [Fact]
    public void ThemeAndBadgeHelper_And_BrandAssets_RenderIconsAndLogos()
    {
        var hiconCal = ThemeAndBadgeHelper.CreateCalendarDayHIcon(13);
        Assert.NotEqual(IntPtr.Zero, hiconCal);
        ThemeAndBadgeHelper.DestroyIcon(hiconCal);

        var hiconMail = ThemeAndBadgeHelper.CreateMailUnreadOverlayHIcon(42);
        Assert.NotEqual(IntPtr.Zero, hiconMail);
        ThemeAndBadgeHelper.DestroyIcon(hiconMail);

        using var mailLogo = BrandAssets.RenderMailLogoBitmap(128);
        Assert.Equal(128, mailLogo.Width);
        using var calLogo = BrandAssets.RenderCalendarLogoBitmap(128, 13);
        Assert.Equal(128, calLogo.Width);
    }

    [Fact]
    public void HotkeyParser_ParsesShortcutsAndCalendarTarget()
    {
        Assert.True(HotkeyParser.TryParse("win+alt+m", out var parsed, out var err));
        Assert.Empty(err);
        Assert.Equal("Win+Alt+M", parsed!.Canonical);

        Assert.False(HotkeyParser.TryParse("M", out _, out var modErr));
        Assert.Contains("modifier", modErr, StringComparison.OrdinalIgnoreCase);

        Assert.Equal(
            "https://calendar.google.com/calendar/u/2/r/tasks",
            HotkeyParser.CalendarViewTargetUrl("https://calendar.google.com/calendar/u/2/r/week", tasksView: true));
        Assert.Null(HotkeyParser.CalendarViewTargetUrl("https://calendar.google.com/calendar/u/0/r/tasks", tasksView: true));
    }

    [Fact]
    public void AccountsState_AddRemoveAndResetPermissions_Works()
    {
        var state = new AccountsState { PermMic = true, PermCamera = true, PermLocation = true };
        Assert.Single(state.Accounts);
        Assert.False(state.RemoveAccount("default")); // Cannot remove the sole account

        var added = state.AddAccount("work@example.com", "Work");
        Assert.Equal(2, state.Accounts.Count);
        Assert.Equal(added.Id, state.ActiveAccountId);
        Assert.True(state.RemoveAccount(added.Id));
        Assert.Single(state.Accounts);
        Assert.Equal("default", state.ActiveAccountId);

        state.ResetStoredPermissions();
        Assert.False(state.PermMic);
        Assert.False(state.PermCamera);
        Assert.False(state.PermLocation);
    }

    [Fact]
    public void AccountInfo_GetSubtitle_HidesDuplicateEmail()
    {
        var emailOnly = new AccountInfo { Id = "default", Email = "andrey@example.com" };
        Assert.Equal("andrey@example.com", emailOnly.GetDisplayLabel(0));
        Assert.Null(emailOnly.GetSubtitle(0));

        var matchingName = new AccountInfo { Id = "acc-2", Email = "andrey@example.com", Name = "ANDREY@EXAMPLE.COM" };
        Assert.Null(matchingName.GetSubtitle(1));

        var distinctName = new AccountInfo { Id = "acc-3", Email = "andrey@example.com", Name = "  Andrey Eremin  " };
        Assert.Equal("Andrey Eremin", distinctName.GetSubtitle(2));

        var unsigned = new AccountInfo { Id = "acc-4" };
        Assert.Equal("Account 4", unsigned.GetDisplayLabel(3));
        Assert.Equal("Sign in to sync this account", unsigned.GetSubtitle(3));

        var nameWithoutEmail = new AccountInfo { Id = "acc-5", Email = "   ", Name = "Work" };
        Assert.Equal("Work", nameWithoutEmail.GetDisplayLabel(4));
        Assert.Equal("Sign in to sync this account", nameWithoutEmail.GetSubtitle(4));
    }

    [Fact]
    public void AccountsState_RemoveActiveAccount_FallsBackToFirstAndTracksWasActive()
    {
        var state = new AccountsState();
        state.Accounts[0].Email = "primary@example.com";
        var acc2 = state.AddAccount();
        var acc3 = state.AddAccount();
        var acc4 = state.AddAccount();
        var acc5 = state.AddAccount();

        // Select the second (logged-out) account as active, then remove accounts 2..5.
        state.ActiveAccountId = acc2.Id;
        Assert.True(state.RemoveAccount(acc2.Id, out var wasActive2));
        Assert.True(wasActive2);
        Assert.Equal("default", state.ActiveAccountId);

        Assert.True(state.RemoveAccount(acc3.Id, out var wasActive3));
        Assert.False(wasActive3);
        Assert.True(state.RemoveAccount(acc4.Id, out var wasActive4));
        Assert.False(wasActive4);
        Assert.True(state.RemoveAccount(acc5.Id, out var wasActive5));
        Assert.False(wasActive5);

        Assert.Single(state.Accounts);
        Assert.Equal("default", state.ActiveAccountId);
        Assert.False(state.RemoveAccount("default", out var wasActiveDefault));
        Assert.False(wasActiveDefault);
    }

    [Fact]
    public void ToastBridge_ExtractsVideoCallUrlAndFormatsContent()
    {
        var url = ToastBridge.ExtractVideoCallUrl("Meeting starting now: (https://meet.google.com/abc-defg-hij).");
        Assert.Equal("https://meet.google.com/abc-defg-hij", url);

        var (title, _, attr) = ToastBridge.FormatToastContent("Desktop Mail", "Desktop Mail", "Notifications are working!");
        Assert.Equal("Notifications Enabled", title);
        Assert.Equal("Mail", attr);
    }

    [Fact]
    public void ContentScriptLoader_IncludesAuthGuard()
    {
        var script = ContentScriptLoader.BuildWebViewBridgeScript(AppKind.Mail);
        Assert.Contains("isAuthFlow()", script);
        Assert.Contains("accounts.google.com", script);
        Assert.Contains("theme_changed", script);
        Assert.DoesNotContain("mail_ready", script);
        Assert.Contains("setInterval(() => { reportTitle(); reportAccount(); }, 2000);", script);
        Assert.Contains("account_detected", script);
        Assert.Contains("avatarUrl", script);
    }

    [Fact]
    public void DebugPreview_ParsesCliFlagAndRespectsOverride()
    {
        var prev = DesktopAppConfig.DebugPreviewOverride;
        try
        {
            DesktopAppConfig.DebugPreviewOverride = false;
            Assert.False(DesktopAppConfig.IsDebugPreviewMode);

            DesktopAppConfig.ConfigureDebugPreviewFromArgs(["desktop-mail.exe", "--debug-preview"]);
            Assert.True(DesktopAppConfig.IsDebugPreviewMode);
        }
        finally
        {
            DesktopAppConfig.DebugPreviewOverride = prev;
        }
    }

    [Fact]
    public void AccountSwitcherSignature_IgnoresNotificationAndBadgeSettingsChanges()
    {
        var state = new AccountsState
        {
            ActiveAccountId = "default",
            NotificationsEnabled = true,
            ShowUnreadBadge = true,
            Accounts =
            [
                new AccountInfo { Id = "default", Email = "a@example.com", UnreadCount = 5 },
                new AccountInfo { Id = "acc-2", Email = "b@example.com", UnreadCount = 0 },
            ],
        };

        var sigBefore = TitleBarAccountStack.ComputeStateSignature(state, AppKind.Mail, isDarkBar: false);
        state.NotificationsEnabled = false;
        state.ShowUnreadBadge = false;
        var sigAfter = TitleBarAccountStack.ComputeStateSignature(state, AppKind.Mail, isDarkBar: false);

        Assert.Equal(sigBefore, sigAfter);

        state.ActiveAccountId = "acc-2";
        var sigSwitched = TitleBarAccountStack.ComputeStateSignature(state, AppKind.Mail, isDarkBar: false);
        Assert.NotEqual(sigBefore, sigSwitched);
    }

    [Theory]
    [InlineData(0u, "")]
    [InlineData(5u, "5")]
    [InlineData(999u, "999")]
    [InlineData(1000u, "1K")]
    [InlineData(1500u, "1K")]
    [InlineData(1000000u, "1M")]
    public void ThemeAndBadgeHelper_FormatsUnreadBadgeText(uint count, string expected)
    {
        Assert.Equal(expected, ThemeAndBadgeHelper.FormatUnreadBadgeText(count));
    }

    [Fact]
    public void NavigationPolicy_BlocksSpoofedDomainsAndRoutesExternalGoogleApps()
    {
        Assert.Equal(UrlCategory.External, NavigationPolicy.ClassifyUrl("https://mail.google.com.evil.com/", AppKind.Mail));
        Assert.Equal(UrlCategory.External, NavigationPolicy.ClassifyUrl("https://meet.google.com/abc-defg-hij", AppKind.Mail));
        Assert.Equal(UrlCategory.External, NavigationPolicy.ClassifyUrl("https://docs.google.com/document/d/1", AppKind.Mail));
        Assert.Equal(UrlCategory.Mailto, NavigationPolicy.ClassifyUrl("mailto:test@example.com", AppKind.Mail));
        Assert.Equal(UrlCategory.Webcal, NavigationPolicy.ClassifyUrl("webcal://example.com/cal.ics", AppKind.Calendar));
    }

    [Fact]
    public void HotkeyParser_RejectsInvalidShortcutsAndSupportsTasksTarget()
    {
        Assert.False(HotkeyParser.TryParse("", out _, out _));
        Assert.False(HotkeyParser.TryParse("M", out _, out _));
        Assert.False(HotkeyParser.TryParse("Win+Alt+", out _, out _));
        Assert.True(HotkeyParser.TryParse("Ctrl+Shift+K", out var parsed, out _));
        Assert.NotNull(parsed);
        Assert.Equal("Ctrl+Shift+K", parsed!.Canonical);

        var tasksUrl = HotkeyParser.CalendarViewTargetUrl(
            "https://calendar.google.com/calendar/u/1/r",
            tasksView: true);
        Assert.Contains("/u/1/r/tasks", tasksUrl);
    }

    [Fact]
    public void ContentScriptLoader_ContainsZeroInnerHtmlAndZeroGoogleDomEdits()
    {
        foreach (var kind in new[] { AppKind.Mail, AppKind.Calendar })
        {
            var script = ContentScriptLoader.BuildWebViewBridgeScript(kind);
            Assert.DoesNotContain(".innerHTML", script);
            Assert.DoesNotContain(".outerHTML", script);
            Assert.DoesNotContain("insertAdjacentHTML", script);
            Assert.DoesNotContain("createElement('style')", script);
        }
    }

    [Fact]
    public void Aumid_InitializeWithZeroHwnd_DoesNotThrow()
    {
        var iconPath = AumidAndProtocolRegistrar.InitializeAumidAndWindowProperties(DesktopAppConfig.ForMail(), IntPtr.Zero);
        Assert.Contains("com.andrey.desktop-mail", iconPath);
    }

    [Theory]
    [InlineData("https://accounts.google.com/v3/signin")]
    [InlineData("https://accounts.google.de/accounts/SetSID?ssdc=1")]
    [InlineData("https://www.google.de/accounts/SetSID?ssdc=1")]
    [InlineData("https://www.google.com/accounts/CheckCookie")]
    [InlineData("https://gds.google.com/web/chip")]
    [InlineData("https://consent.google.com/m")]
    public void NavigationPolicy_KeepsAllGoogleAuthAndRedirectFlowsInApp(string url)
    {
        Assert.True(NavigationPolicy.IsAuthFlow(url));
        Assert.Equal(UrlCategory.Auth, NavigationPolicy.ClassifyUrl(url, AppKind.Mail));
        Assert.Equal(UrlCategory.Auth, NavigationPolicy.ClassifyUrl(url, AppKind.Calendar));
    }

    [Fact]
    public void AvatarStructureSignature_IsInvariantAcrossActiveSwitchAndUnreadChanges()
    {
        var state = new AccountsState
        {
            ActiveAccountId = "default",
            Accounts =
            [
                new AccountInfo { Id = "default", Email = "a@example.com", UnreadCount = 5 },
                new AccountInfo { Id = "acc-2", Email = "b@example.com", UnreadCount = 0 },
            ],
        };
        var s1 = TitleBarAccountStack.ComputeStructureSignature(state, isDarkBar: false);
        state.ActiveAccountId = "acc-2";
        state.Accounts[0].UnreadCount = 0;
        state.Accounts[1].UnreadCount = 9;
        var s2 = TitleBarAccountStack.ComputeStructureSignature(state, isDarkBar: false);
        Assert.Equal(s1, s2);
    }

    [Fact]
    public void BrandAssets_EnsureAppIcoPath_CreatesValidIcoFile()
    {
        var icoPath = BrandAssets.EnsureAppIcoPath(DesktopAppConfig.ForMail());
        Assert.True(File.Exists(icoPath));
        var bytes = File.ReadAllBytes(icoPath);
        Assert.True(bytes.Length > 100);
        Assert.Equal(0, bytes[0]);
        Assert.Equal(0, bytes[1]);
        Assert.Equal(1, bytes[2]); // ICO type
        Assert.Equal(0, bytes[3]);
    }

    [Fact]
    public void UpdateChecker_ComparesVersionsAndParsesSha256()
    {
        Assert.False(string.IsNullOrWhiteSpace(DesktopAppConfig.GetVersionString()));
        Assert.True(UpdateChecker.IsNewerVersion("1.1.0", "1.0.0"));
        Assert.True(UpdateChecker.IsNewerVersion("1.0.0", "1.0.0-rc3"));
        Assert.True(UpdateChecker.IsNewerVersion("1.0.0-rc3", "1.0.0-rc2"));
        Assert.False(UpdateChecker.IsNewerVersion("1.0.0-rc3", "1.0.0-rc3"));
        Assert.False(UpdateChecker.IsNewerVersion("1.0.0-rc2", "1.0.0-rc3"));
        Assert.False(UpdateChecker.IsNewerVersion("0.9.0", "1.0.0-rc3"));

        var sums = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  *desktop-mail-setup.exe\n";
        Assert.Equal(
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            UpdateChecker.ParseSha256ForAsset(sums, "desktop-mail-setup.exe"));
    }

    [Fact]
    public void CreateMailUnreadOverlayHIcon_ScalesWithWindowDpi()
    {
        var h144 = ThemeAndBadgeHelper.CreateMailUnreadOverlayHIcon(17, 144);
        var h192 = ThemeAndBadgeHelper.CreateMailUnreadOverlayHIcon(17, 192);
        try
        {
            Assert.NotEqual(IntPtr.Zero, h144);
            Assert.NotEqual(IntPtr.Zero, h192);
            using var icon144 = System.Drawing.Icon.FromHandle(h144);
            using var icon192 = System.Drawing.Icon.FromHandle(h192);
            Assert.Equal(24, icon144.Width);
            Assert.Equal(24, icon144.Height);
            Assert.Equal(32, icon192.Width);
            Assert.Equal(32, icon192.Height);
        }
        finally
        {
            if (h144 != IntPtr.Zero) ThemeAndBadgeHelper.DestroyIcon(h144);
            if (h192 != IntPtr.Zero) ThemeAndBadgeHelper.DestroyIcon(h192);
        }
    }

    [Fact]
    public void IsOpaqueAvatarImage_RejectsTransparentRing_AcceptsOpaquePhoto()
    {
        using var ringBmp = new System.Drawing.Bitmap(32, 32, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
        using (var g = System.Drawing.Graphics.FromImage(ringBmp))
        {
            g.Clear(System.Drawing.Color.Transparent);
            using var pen = new System.Drawing.Pen(System.Drawing.Color.MediumSlateBlue, 2f);
            g.DrawEllipse(pen, 2, 2, 28, 28);
        }
        using var ringMs = new MemoryStream();
        ringBmp.Save(ringMs, System.Drawing.Imaging.ImageFormat.Png);
        Assert.False(TitleBarAccountStack.IsOpaqueAvatarImage(ringMs.ToArray()));

        using var photoBmp = new System.Drawing.Bitmap(32, 32, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
        using (var g = System.Drawing.Graphics.FromImage(photoBmp))
        {
            g.Clear(System.Drawing.Color.Orange);
        }
        using var photoMs = new MemoryStream();
        photoBmp.Save(photoMs, System.Drawing.Imaging.ImageFormat.Png);
        Assert.True(TitleBarAccountStack.IsOpaqueAvatarImage(photoMs.ToArray()));
    }

    [Fact]
    public void ComputeTitleBarHeightDip_SubtractsOnePhysicalPixelAcrossDpis()
    {
        Assert.Equal(31.0, MainWindow.ComputeTitleBarHeightDip(32, 1.0), 3);
        Assert.Equal(31.2, MainWindow.ComputeTitleBarHeightDip(40, 1.25), 3);
        Assert.Equal(47.0 / 1.5, MainWindow.ComputeTitleBarHeightDip(48, 1.5), 3);
        Assert.Equal(31.5, MainWindow.ComputeTitleBarHeightDip(64, 2.0), 3);
    }

    [Fact]
    public void TitleBarEffectsController_GetFixedColor_ReturnsTwoFixedColorsPerApp()
    {
        Assert.Equal(Windows.UI.Color.FromArgb(255, 0xF6, 0xF8, 0xFC), TitleBarEffectsController.GetFixedColor(AppKind.Mail, isDark: false));
        Assert.Equal(Windows.UI.Color.FromArgb(255, 0x1F, 0x1F, 0x1F), TitleBarEffectsController.GetFixedColor(AppKind.Mail, isDark: true));
        Assert.Equal(Windows.UI.Color.FromArgb(255, 0xF8, 0xFA, 0xFD), TitleBarEffectsController.GetFixedColor(AppKind.Calendar, isDark: false));
        Assert.Equal(Windows.UI.Color.FromArgb(255, 0x1F, 0x1F, 0x1F), TitleBarEffectsController.GetFixedColor(AppKind.Calendar, isDark: true));
    }

    [Fact]
    public void CalendarJumpListTasks_ExcludeNewEvent_AndSupportCalendarViews()
    {
        var tasks = JumpListHelper.GetCalendarTasks();
        Assert.DoesNotContain(tasks, t => t.Title == "New Event" || t.Arguments == "--new-event");
        Assert.Contains(tasks, t => t.Title == "Go to Today" && t.Arguments.Contains("/r/day"));
        Assert.Contains(tasks, t => t.Title == "5-Days Week" && t.Arguments.Contains("/r/customday"));
        Assert.Null(ProtocolHandler.ResolveActivationUrl(["--new-event"], AppKind.Calendar));
        Assert.Equal("https://calendar.google.com/calendar/u/0/r/customday",
            ProtocolHandler.ResolveActivationUrl(["--5-days-week"], AppKind.Calendar));
    }

    [Theory]
    [InlineData("https://accounts.google.co.uk/v3/signin")]
    [InlineData("https://accounts.google.fr/ServiceLogin")]
    [InlineData("https://www.google.co.jp/accounts/SetSID?ssdc=1")]
    [InlineData("https://www.google.co.uk/accounts/Logout")]
    [InlineData("https://myaccount.google.de/security")]
    [InlineData("https://consent.google.de/m?continue=https://mail.google.com")]
    [InlineData("https://accounts.youtube.com/accounts/SetSID")]
    [InlineData("https://sub.accounts.google.com/v3/signin")]
    public void NavigationPolicy_CountryTldAndAccountsRedirects_StayInAuthFlow(string url)
    {
        Assert.True(NavigationPolicy.IsAuthFlow(url));
        Assert.Equal(UrlCategory.Auth, NavigationPolicy.ClassifyUrl(url, AppKind.Mail));
        Assert.Equal(UrlCategory.Auth, NavigationPolicy.ClassifyUrl(url, AppKind.Calendar));
    }

    [Theory]
    [InlineData("https://accounts.google.com.evil.test/v3/signin")]
    [InlineData("https://www.google.com/search?q=accounts")]
    [InlineData("https://mail.google.com/mail/u/0/")]
    [InlineData("not-a-url")]
    [InlineData(null)]
    public void NavigationPolicy_NonAuthUrls_AreNotClassifiedAsAuthFlow(string? url)
    {
        Assert.False(NavigationPolicy.IsAuthFlow(url));
    }

    [Theory]
    [InlineData("https://example.com/path?a=1", true)]
    [InlineData("  http://localhost:8080/callback  ", true)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData("file:///C:/Windows/System32/cmd.exe", false)]
    [InlineData("data:text/html,<script>alert(1)</script>", false)]
    [InlineData("mailto:alice@example.com", false)]
    [InlineData("/relative/path", false)]
    [InlineData("", false)]
    public void NavigationPolicy_TryValidateExternalUrl_EnforcesHttpAndHttpsWithHost(string rawUrl, bool expectedValid)
    {
        var ok = NavigationPolicy.TryValidateExternalUrl(rawUrl, out var validUri);
        Assert.Equal(expectedValid, ok);
        if (expectedValid)
        {
            Assert.NotNull(validUri);
            Assert.True(validUri!.Scheme == Uri.UriSchemeHttps || validUri.Scheme == Uri.UriSchemeHttp);
        }
        else
        {
            Assert.Null(validUri);
        }
    }

    [Fact]
    public void NavigationPolicy_ExtractRedirectTarget_ValidatesHostAndPath()
    {
        var qTarget = NavigationPolicy.ExtractRedirectTarget(
            new Uri("https://www.google.com/url?q=https%3A%2F%2Fexample.org%2Fdoc&sa=D"));
        Assert.Equal("https://example.org/doc", qTarget);

        var urlTarget = NavigationPolicy.ExtractRedirectTarget(
            new Uri("https://www.google.co.uk/url?url=https%3A%2F%2Fexample.net%2Fmeet"));
        Assert.Equal("https://example.net/meet", urlTarget);

        Assert.Null(NavigationPolicy.ExtractRedirectTarget(
            new Uri("https://evil.com/url?q=https://example.org")));
        Assert.Null(NavigationPolicy.ExtractRedirectTarget(
            new Uri("https://www.google.com/search?q=https://example.org")));
        Assert.Null(NavigationPolicy.ExtractRedirectTarget(
            new Uri("https://www.google.com/url?q=%20%20")));
    }

    [Fact]
    public void ProtocolHandler_RejectsOversizedIcsFile()
    {
        var tempPath = Path.Combine(Path.GetTempPath(), $"oversized_{Guid.NewGuid():N}.ics");
        try
        {
            using (var fs = new FileStream(tempPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                fs.SetLength((10L * 1024 * 1024) + 128);
            }

            var resolved = ProtocolHandler.ResolveActivationUrl([tempPath], AppKind.Calendar);
            Assert.Equal("https://calendar.google.com/calendar/u/0/r/settings/export", resolved);
        }
        finally
        {
            if (File.Exists(tempPath))
            {
                File.Delete(tempPath);
            }
        }
    }

    [Fact]
    public void ProtocolHandler_PreservesActiveAccountIndex_ForMailAndCalendar()
    {
        const string mailUrl = "https://mail.google.com/mail/u/2/#inbox";
        const string calUrl = "https://calendar.google.com/calendar/u/3/r/week";

        Assert.Equal("u/2", ProtocolHandler.ExtractAccountPrefix(mailUrl, AppKind.Mail));
        Assert.Equal("u/3", ProtocolHandler.ExtractAccountPrefix(calUrl, AppKind.Calendar));
        Assert.Equal("u/0", ProtocolHandler.ExtractAccountPrefix("https://accounts.google.com/v3/signin", AppKind.Mail));

        Assert.Equal("https://mail.google.com/mail/u/2/#inbox?compose=new",
            ProtocolHandler.MailComposeTargetUrl(mailUrl));
        Assert.Equal("https://mail.google.com/mail/u/2/#inbox?compose=new",
            ProtocolHandler.ResolveActivationUrl(["--compose"], AppKind.Mail, mailUrl));
        Assert.Equal("https://mail.google.com/mail/u/2/#starred",
            ProtocolHandler.ResolveActivationUrl(["--url=https://mail.google.com/mail/u/0/#starred"], AppKind.Mail, mailUrl));

        var mailto = ProtocolHandler.ParseMailtoUrl("mailto:bob@example.com?subject=Hi");
        Assert.NotNull(mailto);
        Assert.StartsWith("https://mail.google.com/mail/u/2/?", ProtocolHandler.ToMailComposeUrl(mailto!, mailUrl));

        Assert.Equal("https://calendar.google.com/calendar/u/3/r/day",
            ProtocolHandler.ResolveActivationUrl(["--today"], AppKind.Calendar, calUrl));
        Assert.Equal("https://calendar.google.com/calendar/u/3/r/tasks",
            ProtocolHandler.ResolveActivationUrl(["--url=https://calendar.google.com/calendar/u/0/r/tasks"], AppKind.Calendar, calUrl));
        Assert.StartsWith("https://calendar.google.com/calendar/u/3/r/settings/addcalendar?cid=",
            ProtocolHandler.ToCalendarSubscribeUrl("webcal://example.com/cal.ics", calUrl));
        Assert.StartsWith("https://calendar.google.com/calendar/u/3/r/eventedit?",
            ProtocolHandler.ToCalendarEventUrl(new IcsEventData(Summary: "Sync"), calUrl));
        Assert.Equal("https://calendar.google.com/calendar/u/3/r/settings/export",
            ProtocolHandler.CalendarImportExportUrl(calUrl));
    }

    [Fact]
    public async Task CleanupRemovedAccountFilesAsync_DeletesAvatarAndProfileDirectory()
    {
        var tempRoot = Path.Combine(Path.GetTempPath(), $"dga_cleanup_{Guid.NewGuid():N}");
        var avatarPath = Path.Combine(tempRoot, "avatars", "acc-test.img");
        var profileDir = Path.Combine(tempRoot, "profiles", "acc-test");
        Directory.CreateDirectory(Path.GetDirectoryName(avatarPath)!);
        Directory.CreateDirectory(Path.Combine(profileDir, "Default"));
        await File.WriteAllTextAsync(avatarPath, "avatar-bytes");
        await File.WriteAllTextAsync(Path.Combine(profileDir, "Default", "Cookies"), "cookie-data");

        try
        {
            await MainWindow.CleanupRemovedAccountFilesAsync(avatarPath, profileDir, maxAttempts: 2, delayMs: 10);

            Assert.False(File.Exists(avatarPath));
            Assert.False(Directory.Exists(profileDir));
        }
        finally
        {
            if (Directory.Exists(tempRoot))
            {
                Directory.Delete(tempRoot, recursive: true);
            }
        }
    }

    [Fact]
    public void ContentScriptLoader_AuthGuardMatchesNavigationPolicyPatterns()
    {
        var script = ContentScriptLoader.BuildWebViewBridgeScript(AppKind.Mail);
        Assert.Contains("isGoogleHost(", script);
        foreach (var domain in NavigationPolicy.GoogleBaseDomains)
        {
            Assert.Contains($"'{domain}'", script);
        }
        foreach (var sld in NavigationPolicy.GoogleSecondLevelLabelList)
        {
            Assert.Contains($"'{sld}'", script);
        }
        foreach (var prefix in NavigationPolicy.AuthHostPrefixes)
        {
            Assert.Contains($"'{prefix}'", script);
        }
        foreach (var host in NavigationPolicy.AuthExactHosts)
        {
            Assert.Contains($"'{host}'", script);
        }
        Assert.Contains($"'{NavigationPolicy.AuthHostSuffix}'", script);
        Assert.Contains($"'{NavigationPolicy.AuthPathPrefix}'", script);
    }

    [Theory]
    [InlineData("https://github.com/developer88/desktop-mail-and-calendar/releases/download/1.0.0/desktop-mail-setup.exe", true)]
    [InlineData("http://github.com/file.exe", false)]
    [InlineData("file:///C:/setup.exe", false)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void UpdateChecker_IsHttpsUrl_RejectsInsecureSchemes(string? url, bool expected)
    {
        Assert.Equal(expected, UpdateChecker.IsHttpsUrl(url));
    }

    [Fact]
    public void UpdateChecker_CleanupStaleStagedInstallers_RemovesOlderVersionsAndParts()
    {
        var tempRoot = Path.Combine(Path.GetTempPath(), $"dga_updates_{Guid.NewGuid():N}");
        DesktopAppConfig.DataDirectoryOverride = tempRoot;
        try
        {
            var config = DesktopAppConfig.ForMail();
            var updatesDir = Path.Combine(config.DataDirectory, "updates");
            Directory.CreateDirectory(updatesDir);

            var oldExe = Path.Combine(updatesDir, "desktop-mail-setup-v0.9.0.exe");
            var oldPart = Path.Combine(updatesDir, "desktop-mail-setup-v1.0.0.exe.part");
            var keepExe = Path.Combine(updatesDir, "desktop-mail-setup-v1.0.1.exe");
            File.WriteAllText(oldExe, "old");
            File.WriteAllText(oldPart, "part");
            File.WriteAllText(keepExe, "keep");

            UpdateChecker.CleanupStaleStagedInstallers(config, keepExe);

            Assert.False(File.Exists(oldExe));
            Assert.False(File.Exists(oldPart));
            Assert.True(File.Exists(keepExe));
        }
        finally
        {
            DesktopAppConfig.DataDirectoryOverride = null;
            if (Directory.Exists(tempRoot))
            {
                Directory.Delete(tempRoot, recursive: true);
            }
        }
    }

    [Fact]
    public async Task SingleInstanceManager_DisposeFromAnotherThread_DoesNotThrow()
    {
        var config = DesktopAppConfig.ForMail();
        var manager = SingleInstanceManager.CreateIsolatedForHarness(config);
        await Task.Run(() => manager.Dispose());
    }

    [Fact]
    public void Win32InteropHelper_BringWindowToFront_ZeroHwndIsSafeNoOp()
    {
        Win32InteropHelper.BringWindowToFront(IntPtr.Zero);
    }

    [Fact]
    public void ProtocolHandler_IcsActivation_RoutesToActiveAccountPrefix()
    {
        var tempIcs = Path.Combine(Path.GetTempPath(), $"dga_test_{Guid.NewGuid():N}.ics");
        try
        {
            File.WriteAllText(tempIcs,
                "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Dentist\r\nDTSTART:20270311T160000\r\nDTEND:20270311T164500\r\nEND:VEVENT\r\nEND:VCALENDAR");

            var urlU2 = ProtocolHandler.ResolveActivationUrl(
                new[] { tempIcs },
                AppKind.Calendar,
                "https://calendar.google.com/calendar/u/2/r/week");
            Assert.NotNull(urlU2);
            Assert.StartsWith("https://calendar.google.com/calendar/u/2/r/eventedit?", urlU2);
            Assert.Contains("text=Dentist", urlU2);

            var urlDefault = ProtocolHandler.ResolveActivationUrl(
                new[] { tempIcs },
                AppKind.Calendar,
                null);
            Assert.NotNull(urlDefault);
            Assert.StartsWith("https://calendar.google.com/calendar/u/0/r/eventedit?", urlDefault);

            // Multi-event .ics falls back to import/export page while preserving active account prefix
            File.WriteAllText(tempIcs,
                "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:One\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:Two\r\nEND:VEVENT\r\nEND:VCALENDAR");
            var multiUrl = ProtocolHandler.ResolveActivationUrl(
                new[] { tempIcs },
                AppKind.Calendar,
                "https://calendar.google.com/calendar/u/2/r/week");
            Assert.Equal("https://calendar.google.com/calendar/u/2/r/settings/export", multiUrl);
        }
        finally
        {
            if (File.Exists(tempIcs)) File.Delete(tempIcs);
        }
    }

    [Fact]
    public void AutostartAndAssociationHelper_BuildDefaultAppsSettingsUri_FormatsAppQuery()
    {
        Assert.Equal(
            "ms-settings:defaultapps?registeredAppUser=Desktop%20Calendar",
            AutostartAndAssociationHelper.BuildDefaultAppsSettingsUri(DesktopAppConfig.ForCalendar()));
        Assert.Equal(
            "ms-settings:defaultapps?registeredAppUser=Desktop%20Mail",
            AutostartAndAssociationHelper.BuildDefaultAppsSettingsUri(DesktopAppConfig.ForMail()));
        Assert.Equal(
            "ms-settings:defaultapps",
            AutostartAndAssociationHelper.BuildDefaultAppsSettingsUri(null));
    }

    [Fact]
    public void AumidAndProtocolRegistrar_Calendar_RegistersIcsAndDetectsUserChoiceConflict()
    {
        if (!OperatingSystem.IsWindows()) return;
        var subPath = $@"Software\DesktopAppsTests_{Guid.NewGuid():N}";
        using var testHive = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(subPath, writable: true);
        Assert.NotNull(testHive);
        try
        {
            var cal = DesktopAppConfig.ForCalendar();
            var ok = AumidAndProtocolRegistrar.RegisterProtocolAssociations(
                cal, @"C:\Program Files\DesktopCalendar\desktop-calendar.exe", testHive);
            Assert.True(ok);

            using (var icsCls = testHive.OpenSubKey(@"Software\Classes\.ics", writable: false))
            {
                Assert.Equal("DesktopCalendar.Assoc.ics", icsCls?.GetValue(null) as string);
                Assert.Equal("text/calendar", icsCls?.GetValue("Content Type") as string);
            }

            var statusClean = AumidAndProtocolRegistrar.GetAssociationStatus(cal, testHive);
            Assert.True(statusClean.IsRegistered);
            Assert.True(statusClean.IsDefaultForAll);
            Assert.Empty(statusClean.UnassignedTargets);

            using (var uc = testHive.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.ics\UserChoice", writable: true))
            {
                uc?.SetValue("ProgId", "AppX18q1gk8kdws5gt2g5c62cxc6qydq7tsw");
            }

            var statusConflict = AumidAndProtocolRegistrar.GetAssociationStatus(cal, testHive);
            Assert.True(statusConflict.IsRegistered);
            Assert.False(statusConflict.IsDefaultForAll);
            Assert.Contains(".ics", statusConflict.UnassignedTargets);
        }
        finally
        {
            Microsoft.Win32.Registry.CurrentUser.DeleteSubKeyTree(subPath, throwOnMissingSubKey: false);
        }
    }

    [Fact]
    public void AumidAndProtocolRegistrar_Mail_RegistersMailtoAndDetectsUserChoiceConflict()
    {
        if (!OperatingSystem.IsWindows()) return;
        var subPath = $@"Software\DesktopAppsTests_{Guid.NewGuid():N}";
        using var testHive = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(subPath, writable: true);
        Assert.NotNull(testHive);
        try
        {
            var mail = DesktopAppConfig.ForMail();
            var ok = AumidAndProtocolRegistrar.RegisterProtocolAssociations(
                mail, @"C:\Program Files\DesktopMail\desktop-mail.exe", testHive);
            Assert.True(ok);

            var statusClean = AumidAndProtocolRegistrar.GetAssociationStatus(mail, testHive);
            Assert.True(statusClean.IsRegistered);
            Assert.True(statusClean.IsDefaultForAll);
            Assert.Empty(statusClean.UnassignedTargets);

            using (var uc = testHive.CreateSubKey(@"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\mailto\UserChoice", writable: true))
            {
                uc?.SetValue("ProgId", "AppXydk58wgm44se4b399557yyyj1w7mbmvd");
            }

            var statusConflict = AumidAndProtocolRegistrar.GetAssociationStatus(mail, testHive);
            Assert.True(statusConflict.IsRegistered);
            Assert.False(statusConflict.IsDefaultForAll);
            Assert.Contains("mailto:", statusConflict.UnassignedTargets);
        }
        finally
        {
            Microsoft.Win32.Registry.CurrentUser.DeleteSubKeyTree(subPath, throwOnMissingSubKey: false);
        }
    }

    [Fact]
    public void AumidAndProtocolRegistrar_TakesOverClassDefaultsAndDetectsUserChoiceLatest()
    {
        if (!OperatingSystem.IsWindows()) return;
        var subPath = $@"Software\DesktopAppsTests_{Guid.NewGuid():N}";
        using var testHive = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(subPath, writable: true);
        Assert.NotNull(testHive);
        try
        {
            using (var ics = testHive.CreateSubKey(@"Software\Classes\.ics", writable: true))
            {
                ics?.SetValue(null, "OtherApp.ics");
            }
            using (var webcalCmd = testHive.CreateSubKey(@"Software\Classes\webcal\shell\open\command", writable: true))
            {
                webcalCmd?.SetValue(null, "\"C:\\OtherApp\\cal.exe\" \"%1\"");
            }

            var cal = DesktopAppConfig.ForCalendar();
            Assert.True(AumidAndProtocolRegistrar.RegisterProtocolAssociations(
                cal, @"C:\Program Files\DesktopCalendar\desktop-calendar.exe", testHive));

            // User-triggered registration updates HKCU class defaults to Desktop Calendar
            using (var icsRead = testHive.OpenSubKey(@"Software\Classes\.ics", writable: false))
            {
                Assert.Equal("DesktopCalendar.Assoc.ics", icsRead?.GetValue(null) as string);
            }
            using (var webcalRead = testHive.OpenSubKey(@"Software\Classes\webcal\shell\open\command", writable: false))
            {
                Assert.Equal("\"C:\\Program Files\\DesktopCalendar\\desktop-calendar.exe\" \"%1\"", webcalRead?.GetValue(null) as string);
            }

            // UserChoiceLatest\ProgId (Windows 11 24H2+) is still detected when OS locks UserChoice to another app
            using (var ucl = testHive.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.ics\UserChoiceLatest\ProgId", writable: true))
            {
                ucl?.SetValue("ProgId", "OtherApp.ics");
            }

            var status = AumidAndProtocolRegistrar.GetAssociationStatus(cal, testHive);
            Assert.False(status.IsDefaultForAll);
            Assert.Contains(".ics", status.UnassignedTargets);
            Assert.DoesNotContain("webcal://", status.UnassignedTargets);

            // When UserChoiceLatest\ProgId matches the app ProgID, it wins over a stale legacy UserChoice entry
            using (var legacy = testHive.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.ics\UserChoice", writable: true))
            {
                legacy?.SetValue("ProgId", "AppX18q1gk8kdws5gt2g5c62cxc6qydq7tsw");
            }
            using (var ucl = testHive.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.ics\UserChoiceLatest\ProgId", writable: true))
            {
                ucl?.SetValue("ProgId", "DesktopCalendar.Assoc.ics");
            }

            var statusLatestOwned = AumidAndProtocolRegistrar.GetAssociationStatus(cal, testHive);
            Assert.True(statusLatestOwned.IsDefaultForAll);
            Assert.Empty(statusLatestOwned.UnassignedTargets);
        }
        finally
        {
            Microsoft.Win32.Registry.CurrentUser.DeleteSubKeyTree(subPath, throwOnMissingSubKey: false);
        }
    }

    [Theory]
    [InlineData("Join https://evil.example/?r=meet.google.com/abc-defg-hij", null)]
    [InlineData("Join https://meet.google.com@evil.example/abc-defg-hij", null)]
    [InlineData("Join https://evil-zoom.us/j/123456789", null)]
    [InlineData("Join https://zoom.us.evil.example/j/123", null)]
    [InlineData("Join https://evil.example/teams.microsoft.com/l/meetup-join/123", null)]
    [InlineData("Join https://evil.example/meet.jit.si/myroom", null)]
    [InlineData("Join https://meet.google.com/", null)]
    [InlineData("Join https://meet.google.com/abc-defg-hij", "https://meet.google.com/abc-defg-hij")]
    [InlineData("Join https://us02web.zoom.us/j/123456789", "https://us02web.zoom.us/j/123456789")]
    [InlineData("Join https://teams.microsoft.com/l/meetup-join/abc", "https://teams.microsoft.com/l/meetup-join/abc")]
    [InlineData("Join https://teams.live.com/meet/938475", "https://teams.live.com/meet/938475")]
    [InlineData("Join https://company.webex.com/meet/alice", "https://company.webex.com/meet/alice")]
    [InlineData("Join https://meet.jit.si/TeamStandup", "https://meet.jit.si/TeamStandup")]
    public void ToastBridge_ExtractVideoCallUrl_ValidatesHostStrictly(string input, string? expected)
    {
        Assert.Equal(expected, ToastBridge.ExtractVideoCallUrl(input));
    }

    [Fact]
    public void AccountsState_GetProfileDirectory_BlocksPathTraversal()
    {
        var tempRoot = Path.Combine(Path.GetTempPath(), $"dga_traversal_{Guid.NewGuid():N}");
        var prevOverride = DesktopAppConfig.DataDirectoryOverride;
        DesktopAppConfig.DataDirectoryOverride = tempRoot;
        try
        {
            var config = DesktopAppConfig.ForMail();
            var state = new AccountsState();
            var profilesRoot = Path.GetFullPath(Path.Combine(config.DataDirectory, "profiles"));

            var valid = new AccountInfo { Id = "acc-1234", ProfileSubdir = Path.Combine("profiles", "acc-1234") };
            Assert.Equal(Path.Combine(profilesRoot, "acc-1234"), state.GetProfileDirectory(config, valid));

            var traversal = new AccountInfo { Id = "acc-evil", ProfileSubdir = @"..\..\Windows\System32" };
            var resolved = state.GetProfileDirectory(config, traversal);
            Assert.True(AccountsState.IsStrictlyUnderDirectory(resolved, profilesRoot));
            Assert.DoesNotContain("System32", resolved, StringComparison.OrdinalIgnoreCase);

            var escapeFromProfiles = new AccountInfo { Id = "acc-up", ProfileSubdir = @"profiles\..\EBWebView" };
            Assert.True(AccountsState.IsStrictlyUnderDirectory(state.GetProfileDirectory(config, escapeFromProfiles), profilesRoot));

            var absOutside = new AccountInfo { Id = "acc-abs", ProfileSubdir = Path.GetTempPath() };
            Assert.True(AccountsState.IsStrictlyUnderDirectory(state.GetProfileDirectory(config, absOutside), profilesRoot));
        }
        finally
        {
            DesktopAppConfig.DataDirectoryOverride = prevOverride;
        }
    }

    [Fact]
    public async Task CleanupRemovedAccountFilesAsync_RefusesToDeleteOutsideProfilesRoot()
    {
        var tempRoot = Path.Combine(Path.GetTempPath(), $"dga_guard_{Guid.NewGuid():N}");
        var profilesRoot = Path.Combine(tempRoot, "profiles");
        var siblingDir = Path.Combine(tempRoot, "EBWebView");
        Directory.CreateDirectory(profilesRoot);
        Directory.CreateDirectory(siblingDir);
        var sentinel = Path.Combine(siblingDir, "keep.txt");
        await File.WriteAllTextAsync(sentinel, "do-not-delete");

        try
        {
            await MainWindow.CleanupRemovedAccountFilesAsync(
                avatarPath: null,
                profileDir: siblingDir,
                maxAttempts: 1,
                delayMs: 10,
                allowedProfilesRoot: profilesRoot);

            Assert.True(Directory.Exists(siblingDir));
            Assert.True(File.Exists(sentinel));
        }
        finally
        {
            if (Directory.Exists(tempRoot))
            {
                Directory.Delete(tempRoot, recursive: true);
            }
        }
    }

    [Fact]
    public void ContentScriptLoader_IncludesTopLevelFrameGuard()
    {
        var script = ContentScriptLoader.BuildWebViewBridgeScript(AppKind.Mail);
        Assert.Contains("if (window.top !== window.self) return;", script);
    }

    [Theory]
    [InlineData("https://mail.google.com/mail/u/0/#inbox", AppKind.Mail, true)]
    [InlineData("http://mail.google.com/mail/u/0/#inbox", AppKind.Mail, false)]
    [InlineData("https://calendar.google.com/calendar/u/0/r", AppKind.Mail, false)]
    [InlineData("https://evil.example/mail.google.com", AppKind.Mail, false)]
    [InlineData("https://calendar.google.com/calendar/u/0/r", AppKind.Calendar, true)]
    [InlineData("https://mail.google.com/mail/u/0/#inbox", AppKind.Calendar, false)]
    [InlineData("https://sub.calendar.google.com/", AppKind.Calendar, false)]
    [InlineData(null, AppKind.Mail, false)]
    public void MainWindow_IsTrustedBridgeSource_EnforcesExactAppHostAndHttps(string? source, AppKind kind, bool expected)
    {
        Assert.Equal(expected, MainWindow.IsTrustedBridgeSource(source, kind));
    }

    [Fact]
    public async Task SingleInstanceManager_ReadBoundedAsync_CapsPayloadLength()
    {
        using var smallReader = new StringReader("desktop-mail.exe\n--compose");
        var ok = await SingleInstanceManager.ReadBoundedAsync(smallReader, 128, System.Threading.CancellationToken.None);
        Assert.Equal("desktop-mail.exe\n--compose", ok);

        using var bigReader = new StringReader(new string('A', 200));
        var rejected = await SingleInstanceManager.ReadBoundedAsync(bigReader, 128, System.Threading.CancellationToken.None);
        Assert.Null(rejected);
    }

    [Theory]
    [InlineData("google.com", true)]
    [InlineData("accounts.google.de", true)]
    [InlineData("www.google.co.uk", true)]
    [InlineData("gds.google.com", true)]
    [InlineData("accounts.youtube.com", true)]
    [InlineData("gstatic.com", true)]
    [InlineData("appspot.com", false)]
    [InlineData("google-analytics.com", false)]
    [InlineData("googleadservices.com", false)]
    [InlineData("googletagmanager.com", false)]
    [InlineData("1e100.net", false)]
    [InlineData("goo.gl", false)]
    [InlineData("foo.google.evil", false)]
    public void NavigationPolicy_IsGoogleHost_TightenedAllowlist(string host, bool expected)
    {
        Assert.Equal(expected, NavigationPolicy.IsGoogleHost(host));
    }

    [Theory]
    [InlineData("https://lh3.googleusercontent.com/a/avatar", true)]
    [InlineData("http://lh3.googleusercontent.com/a/avatar", false)]
    [InlineData("file:///C:/avatar.png", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void TitleBarAccountStack_IsAllowedAvatarUrl_RequiresHttps(string? url, bool expected)
    {
        Assert.Equal(expected, TitleBarAccountStack.IsAllowedAvatarUrl(url, out _));
    }

    [Fact]
    public void UpdateChecker_ParseSha256ForAsset_RejectsNonHexHashes()
    {
        var nonHex = new string('z', 64) + "  desktop-mail-setup.exe\n";
        Assert.Null(UpdateChecker.ParseSha256ForAsset(nonHex, "desktop-mail-setup.exe"));
    }

    [Fact]
    public void AccountsStore_Save_IsAtomicAndLeavesNoTempFile()
    {
        var tempDir = Path.Combine(Path.GetTempPath(), $"desktop-apps-store-{Guid.NewGuid():N}");
        DesktopAppConfig.DataDirectoryOverride = tempDir;
        try
        {
            var config = DesktopAppConfig.ForMail();
            var state = new AccountsState { NotificationsEnabled = false };
            state.AddAccount("alice@example.com", "Alice");

            AccountsStore.Save(config, state);

            var storePath = AccountsStore.GetStorePath(config);
            Assert.True(File.Exists(storePath));
            Assert.False(File.Exists(storePath + ".tmp"));

            var loaded = AccountsStore.Load(config);
            Assert.False(loaded.NotificationsEnabled);
            Assert.Equal(2, loaded.Accounts.Count);
            Assert.Equal("alice@example.com", loaded.ActiveAccount.Email);
        }
        finally
        {
            DesktopAppConfig.DataDirectoryOverride = null;
            if (Directory.Exists(tempDir)) Directory.Delete(tempDir, recursive: true);
        }
    }

    [Fact]
    public void AccountsStore_Load_BacksUpCorruptJsonBeforeDefaulting()
    {
        var tempDir = Path.Combine(Path.GetTempPath(), $"desktop-apps-corrupt-{Guid.NewGuid():N}");
        Directory.CreateDirectory(tempDir);
        DesktopAppConfig.DataDirectoryOverride = tempDir;
        try
        {
            var config = DesktopAppConfig.ForMail();
            Directory.CreateDirectory(config.DataDirectory);
            var storePath = AccountsStore.GetStorePath(config);
            var backupPath = AccountsStore.GetBackupPath(config);
            const string corruptJson = "{ this is not valid json";
            File.WriteAllText(storePath, corruptJson);

            var loaded = AccountsStore.Load(config);
            Assert.Single(loaded.Accounts);
            Assert.Equal("default", loaded.ActiveAccountId);
            Assert.True(File.Exists(backupPath));
            Assert.Equal(corruptJson, File.ReadAllText(backupPath));
        }
        finally
        {
            DesktopAppConfig.DataDirectoryOverride = null;
            if (Directory.Exists(tempDir)) Directory.Delete(tempDir, recursive: true);
        }
    }

    [Fact]
    public void CrashLogger_LogException_WritesFormattedEntry()
    {
        var tempDir = Path.Combine(Path.GetTempPath(), $"desktop-apps-crash-{Guid.NewGuid():N}");
        DesktopAppConfig.DataDirectoryOverride = tempDir;
        try
        {
            var config = DesktopAppConfig.ForCalendar();
            CrashLogger.LogException(config, "TestSource", new InvalidOperationException("boom"), "test message");

            var logPath = CrashLogger.GetLogPath(config);
            Assert.True(File.Exists(logPath));
            var content = File.ReadAllText(logPath);
            Assert.Contains("TestSource", content);
            Assert.Contains("test message", content);
            Assert.Contains("InvalidOperationException", content);
            Assert.Contains("boom", content);
        }
        finally
        {
            DesktopAppConfig.DataDirectoryOverride = null;
            if (Directory.Exists(tempDir)) Directory.Delete(tempDir, recursive: true);
        }
    }

    [Fact]
    public void ProtocolHandler_ParseMailtoUrl_HandlesMalformedPercentEncoding()
    {
        var data = ProtocolHandler.ParseMailtoUrl("mailto:user%ZZ@example.com?subject=Hi");
        Assert.NotNull(data);
        Assert.Equal("user%ZZ@example.com", data.To);
        Assert.Equal("Hi", data.Subject);
    }

    [Fact]
    public void ProtocolHandler_ResolveActivationUrl_PreservesQueryContainingAccountPrefix()
    {
        var url = "https://mail.google.com/mail/u/0/#inbox?next=/mail/u/0/settings";
        var resolved = ProtocolHandler.ResolveActivationUrl(
            [$"--url={url}"],
            AppKind.Mail,
            "https://mail.google.com/mail/u/2/#inbox");

        Assert.NotNull(resolved);
        Assert.StartsWith("https://mail.google.com/mail/u/2/", resolved);
        Assert.Contains("next=/mail/u/0/settings", resolved);
    }

    [Fact]
    public void ContentScriptLoader_BuildWebViewBridgeScript_ReflectsNotificationsEnabled()
    {
        var enabledScript = ContentScriptLoader.BuildWebViewBridgeScript(AppKind.Mail, notificationsEnabled: true);
        var disabledScript = ContentScriptLoader.BuildWebViewBridgeScript(AppKind.Mail, notificationsEnabled: false);

        Assert.Contains("window.__desktopNotificationsEnabled = true;", enabledScript);
        Assert.Contains("window.__desktopNotificationsEnabled = false;", disabledScript);
    }

    [Fact]
    public void UpdateChecker_SelectLatestRelease_RespectsPrereleaseChannel()
    {
        const string json = """
        [
            { "tag_name": "1.0.0-rc7", "prerelease": true, "draft": false },
            { "tag_name": "1.0.0-rc8", "prerelease": true, "draft": true },
            { "tag_name": "0.9.5", "prerelease": false, "draft": false }
        ]
        """;

        using var doc = System.Text.Json.JsonDocument.Parse(json);
        Assert.True(UpdateChecker.IsPrereleaseVersion("1.0.0-rc6"));
        Assert.False(UpdateChecker.IsPrereleaseVersion("1.0.0"));

        var forPrerelease = UpdateChecker.SelectLatestRelease(doc.RootElement, includePrereleases: true);
        Assert.NotNull(forPrerelease);
        Assert.Equal("1.0.0-rc7", forPrerelease.Value.GetProperty("tag_name").GetString());

        var forStable = UpdateChecker.SelectLatestRelease(doc.RootElement, includePrereleases: false);
        Assert.NotNull(forStable);
        Assert.Equal("0.9.5", forStable.Value.GetProperty("tag_name").GetString());
    }

    [Fact]
    public void DesktopAppConfig_CompanyName_MatchesSharedBuildProps()
    {
        Assert.Equal("Andrey Eremin", DesktopAppConfig.CompanyName);
    }

    [Fact]
    public void Win32InteropHelper_TaskbarList_IsThreadLocal()
    {
        Win32InteropHelper.ReleaseTaskbarList();
        Assert.True(Win32InteropHelper.IsTaskbarListOwnedByCurrentThread());
    }

    [Fact]
    public void DesktopAppConfig_HasAcceptedTerms_PromptsFreshAndUpgradedUsers()
    {
        var tempRoot = Path.Combine(Path.GetTempPath(), $"dga_terms_{Guid.NewGuid():N}");
        var prevOverride = DesktopAppConfig.DataDirectoryOverride;
        DesktopAppConfig.DataDirectoryOverride = tempRoot;
        try
        {
            var config = DesktopAppConfig.ForMail();

            // Fresh install: neither marker exists -> must prompt for terms
            Assert.True(config.IsFirstRun());
            Assert.False(config.HasAcceptedTerms());

            // Older version upgrade: only .first_run_completed exists -> must still prompt for terms
            config.MarkFirstRunCompleted();
            Assert.False(config.IsFirstRun());
            Assert.False(config.HasAcceptedTerms());

            // Stale terms version -> must re-prompt for terms
            File.WriteAllText(config.TermsAcceptedMarkerPath, "0");
            Assert.False(config.HasAcceptedTerms());

            // Accepting current terms persists both markers
            config.MarkTermsAccepted();
            Assert.True(config.HasAcceptedTerms());
            Assert.False(config.IsFirstRun());
            Assert.Equal(DesktopAppConfig.CurrentTermsVersion, File.ReadAllText(config.TermsAcceptedMarkerPath).Trim());
        }
        finally
        {
            DesktopAppConfig.DataDirectoryOverride = prevOverride;
            if (Directory.Exists(tempRoot))
            {
                Directory.Delete(tempRoot, recursive: true);
            }
        }
    }

    [Fact]
    public void LegalTerms_ContainsDisclaimerAndMitLicense()
    {
        Assert.Contains("NO AFFILIATION WITH GOOGLE", LegalTerms.LicenseAndDisclaimerText);
        Assert.Contains("MIT LICENSE", LegalTerms.LicenseAndDisclaimerText);
        Assert.Contains("WITHOUT WARRANTY OF ANY KIND", LegalTerms.LicenseAndDisclaimerText);
    }

    [Fact]
    public void Win32InteropHelper_CalculateCenteredPosition_CentersAndClampsToWorkArea()
    {
        // Normal center over main window
        var centered = Win32InteropHelper.CalculateCenteredPosition(
            ownerX: 200, ownerY: 100, ownerWidth: 1280, ownerHeight: 800,
            childWidth: 520, childHeight: 650,
            workAreaX: 0, workAreaY: 0, workAreaWidth: 1920, workAreaHeight: 1040);
        Assert.Equal(580, centered.X);
        Assert.Equal(175, centered.Y);

        // Clamp when owner is pushed past top-left of work area
        var clampedTopLeft = Win32InteropHelper.CalculateCenteredPosition(
            ownerX: -300, ownerY: -200, ownerWidth: 600, ownerHeight: 400,
            childWidth: 740, childHeight: 620,
            workAreaX: 0, workAreaY: 0, workAreaWidth: 1920, workAreaHeight: 1040);
        Assert.Equal(0, clampedTopLeft.X);
        Assert.Equal(0, clampedTopLeft.Y);

        // Clamp when owner is near bottom-right of a second monitor
        var clampedBottomRight = Win32InteropHelper.CalculateCenteredPosition(
            ownerX: 3400, ownerY: 700, ownerWidth: 800, ownerHeight: 600,
            childWidth: 740, childHeight: 620,
            workAreaX: 1920, workAreaY: 0, workAreaWidth: 1920, workAreaHeight: 1040);
        Assert.Equal(1920 + 1920 - 740, clampedBottomRight.X);
        Assert.Equal(1040 - 620, clampedBottomRight.Y);

        // Safe no-op with null AppWindow
        Win32InteropHelper.CenterOverOwner(null, IntPtr.Zero);
    }

    [Theory]
    [InlineData(false, false, true)]
    [InlineData(true, false, false)]
    [InlineData(false, true, false)]
    [InlineData(true, true, false)]
    public void MainWindow_ShouldInitializeSubview_GuardsConcurrentAndRepeatInit(
        bool hasCoreWebView2,
        bool isInitializing,
        bool expected)
    {
        Assert.Equal(expected, MainWindow.ShouldInitializeSubview(hasCoreWebView2, isInitializing));
    }

    [Fact]
    public void MainWindow_WebView_EnablesAllowDropAndLazySubviewInit()
    {
        var repoRoot = FindRepoRoot();
        var mainWindowCs = File.ReadAllText(Path.Combine(repoRoot, "winui", "DesktopApps.Core", "MainWindow.cs"));
        var webViewCs = File.ReadAllText(Path.Combine(repoRoot, "winui", "DesktopApps.Core", "MainWindow.WebView.cs"));
        var contentScriptCs = File.ReadAllText(Path.Combine(repoRoot, "winui", "DesktopApps.Core", "ContentScriptLoader.cs"));

        // Host-level AllowDrop is enabled on host grid, account WebView2, and subview WebView2
        Assert.Contains("_webViewHost = new() { AllowDrop = true };", mainWindowCs);
        Assert.Contains("_subviewWebView = new() { Visibility = Visibility.Collapsed, AllowDrop = true };", mainWindowCs);
        Assert.Contains("new Microsoft.UI.Xaml.Controls.WebView2 { AllowDrop = true }", webViewCs);

        // Subview is lazily initialized in OpenSubviewAsync rather than eagerly in ActivateAccountWebViewAsync
        var activateStart = webViewCs.IndexOf("ActivateAccountWebViewAsync(", StringComparison.Ordinal);
        var configureStart = webViewCs.IndexOf("ConfigureCoreWebView(", StringComparison.Ordinal);
        Assert.True(activateStart >= 0 && configureStart > activateStart);
        var activateBody = webViewCs[activateStart..configureStart];
        Assert.DoesNotContain("_subviewWebView.EnsureCoreWebView2Async", activateBody);
        Assert.Contains("await EnsureSubviewInitializedAsync();", webViewCs);
        Assert.Contains("await _subviewWebView.EnsureCoreWebView2Async(env);", webViewCs);

        // No Google DOM drag/drop script injection
        Assert.DoesNotContain("dragover", contentScriptCs, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("DataTransfer", contentScriptCs, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("innerHTML", contentScriptCs, StringComparison.OrdinalIgnoreCase);
    }

    private static string FindRepoRoot()
    {
        var dir = AppContext.BaseDirectory;
        while (!string.IsNullOrEmpty(dir))
        {
            if (File.Exists(Path.Combine(dir, "package.json")))
            {
                return dir;
            }
            dir = Directory.GetParent(dir)?.FullName;
        }
        throw new DirectoryNotFoundException("Could not locate repository root containing package.json.");
    }
}
