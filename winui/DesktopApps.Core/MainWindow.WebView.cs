using System;
using System.IO;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.Web.WebView2.Core;

namespace DesktopApps.Core;

public sealed partial class MainWindow
{
    private async Task ActivateAccountWebViewAsync(string accountId, string[]? args = null)
    {
        if (!_config.HasAcceptedTerms())
        {
            _webViewHost.Visibility = Visibility.Collapsed;
            _subviewWebView.Visibility = Visibility.Collapsed;
            return;
        }

        foreach (var kv in _accountWebViews)
        {
            kv.Value.Visibility = kv.Key == accountId ? Visibility.Visible : Visibility.Collapsed;
        }

        if (_accountWebViews.TryGetValue(accountId, out var existingWv))
        {
            ApplyZoomToWebView(existingWv);
            return;
        }

        var account = _accountsState.Accounts.Find(a => a.Id == accountId) ?? _accountsState.ActiveAccount;
        var profileDir = _accountsState.GetProfileDirectory(_config, account);
        Directory.CreateDirectory(profileDir);

        var webView = new Microsoft.UI.Xaml.Controls.WebView2 { AllowDrop = true };
        _accountWebViews[accountId] = webView;
        _webViewHost.Children.Add(webView);

        var env = await CoreWebView2Environment.CreateWithOptionsAsync(null, profileDir, null);
        await webView.EnsureCoreWebView2Async(env);
        if (!_accountWebViews.ContainsKey(accountId)) return;
        ConfigureCoreWebView(webView.CoreWebView2, accountId, isSubview: false);
        ApplyZoomToWebView(webView);

        await webView.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(
            ContentScriptLoader.BuildWebViewBridgeScript(_config.Kind, _accountsState.NotificationsEnabled));

        var initialTarget = (args is not null ? ProtocolHandler.ResolveActivationUrl(args, _config.Kind) : null)
            ?? _config.InitialUrl;
        webView.Source = new Uri(initialTarget);
    }

    private void ConfigureCoreWebView(CoreWebView2 core, string accountId, bool isSubview)
    {
        core.Settings.UserAgent = _config.UserAgent;
#if DEBUG
        core.Settings.AreDevToolsEnabled = true;
#else
        core.Settings.AreDevToolsEnabled = DesktopAppConfig.IsDebugPreviewMode;
#endif

        core.PermissionRequested += (_, args) =>
        {
            switch (args.PermissionKind)
            {
                case CoreWebView2PermissionKind.Microphone:
                    args.State = _accountsState.PermMic ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
                    break;
                case CoreWebView2PermissionKind.Camera:
                    args.State = _accountsState.PermCamera ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
                    break;
                case CoreWebView2PermissionKind.Geolocation:
                    args.State = _accountsState.PermLocation ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
                    break;
                case CoreWebView2PermissionKind.Notifications:
                    args.State = _accountsState.NotificationsEnabled ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
                    break;
            }
        };

        core.NavigationStarting += (_, args) =>
        {
            var cat = NavigationPolicy.ClassifyUrl(args.Uri, _config.Kind);
            if (cat == UrlCategory.Auth && !isSubview && _config.Kind == AppKind.Mail)
            {
                var authAccount = _accountsState.Accounts.Find(a => a.Id == accountId);
                if (authAccount is not null && authAccount.UnreadCount != 0)
                {
                    authAccount.UnreadCount = 0;
                    AccountsStore.Save(_config, _accountsState);
                    RefreshAccountSwitcher();
                    UpdateUnreadBadge();
                }
            }
            if (TryHandleProtocolNavigation(core, cat, args.Uri))
            {
                args.Cancel = true;
                return;
            }
            else if (cat == UrlCategory.External)
            {
                // Never kick SSO / 2FA / passkey redirects out to the external browser while signing in
                if (NavigationPolicy.IsAuthFlow(core.Source)
                    && Uri.TryCreate(args.Uri, UriKind.Absolute, out var targetUri)
                    && NavigationPolicy.IsGoogleHost(targetUri.Host))
                {
                    return;
                }
                args.Cancel = true;
                AutostartAndAssociationHelper.OpenExternalUrl(args.Uri);
            }
        };

        core.NewWindowRequested += (_, args) =>
        {
            var cat = NavigationPolicy.ClassifyUrl(args.Uri, _config.Kind);
            args.Handled = true;

            if (cat == UrlCategory.InApp && !isSubview)
            {
                OpenSubview(args.Uri);
            }
            else if (cat == UrlCategory.Auth)
            {
                core.Navigate(args.Uri);
            }
            else if (TryHandleProtocolNavigation(core, cat, args.Uri))
            {
                // Handled in-app (mailto:/webcal:)
            }
            else
            {
                AutostartAndAssociationHelper.OpenExternalUrl(args.Uri);
            }
        };

        core.NavigationCompleted += (_, args) =>
        {
            if (args.IsSuccess && Math.Abs(_zoomFactor - 1.0) > 0.001)
            {
                ApplyZoomToCore(core);
            }
            if (isSubview || accountId != _accountsState.ActiveAccountId) return;
            if (!args.IsSuccess && args.WebErrorStatus is CoreWebView2WebErrorStatus.Disconnected
                or CoreWebView2WebErrorStatus.HostNameNotResolved
                or CoreWebView2WebErrorStatus.ConnectionAborted
                or CoreWebView2WebErrorStatus.ConnectionReset
                or CoreWebView2WebErrorStatus.Timeout
                or CoreWebView2WebErrorStatus.CannotConnect)
            {
                _offlineOverlay.Visibility = Visibility.Visible;
                if (_config.Kind == AppKind.Mail)
                {
                    _titleBarEffects.ApplyColors(_titleBarEffects.GetDefaultColor(), animate: false);
                }
            }
            else if (args.IsSuccess)
            {
                _offlineOverlay.Visibility = Visibility.Collapsed;
                if (_config.Kind == AppKind.Mail && NavigationPolicy.ClassifyUrl(core.Source, _config.Kind) != UrlCategory.InApp)
                {
                    _titleBarEffects.ApplyColors(_titleBarEffects.GetDefaultColor(), animate: false);
                }
            }
        };

        if (!isSubview)
        {
            core.WebMessageReceived += (_, args) =>
            {
                if (!IsTrustedBridgeSource(args.Source, _config.Kind)) return;
                HandleWebMessage(accountId, args.TryGetWebMessageAsString());
            };
        }
    }

    private bool TryHandleProtocolNavigation(CoreWebView2 core, UrlCategory cat, string uri)
    {
        if (cat == UrlCategory.Mailto && _config.Kind == AppKind.Mail)
        {
            var mailto = ProtocolHandler.ParseMailtoUrl(uri);
            if (mailto is not null)
            {
                core.Navigate(ProtocolHandler.ToMailComposeUrl(mailto, core.Source));
                return true;
            }
        }
        else if (cat == UrlCategory.Webcal && _config.Kind == AppKind.Calendar)
        {
            core.Navigate(ProtocolHandler.ToCalendarSubscribeUrl(uri, core.Source));
            return true;
        }
        return false;
    }

    private void SyncNotificationPermissionToWebViews()
    {
        var enabledJs = _accountsState.NotificationsEnabled ? "true" : "false";
        var script = $"window.__desktopNotificationsEnabled = {enabledJs};";
        foreach (var wv in _accountWebViews.Values)
        {
            if (wv.CoreWebView2 is { } core)
            {
                _ = core.ExecuteScriptAsync(script);
            }
        }
    }

    public static bool IsTrustedBridgeSource(string? source, AppKind kind)
    {
        if (string.IsNullOrWhiteSpace(source)) return false;
        if (!Uri.TryCreate(source, UriKind.Absolute, out var uri)) return false;
        if (uri.Scheme != Uri.UriSchemeHttps) return false;

        var expectedHost = kind == AppKind.Mail ? "mail.google.com" : "calendar.google.com";
        return string.Equals(uri.Host, expectedHost, StringComparison.OrdinalIgnoreCase);
    }

    private Task? _subviewInitTask;

    internal static bool ShouldInitializeSubview(bool hasCoreWebView2, bool isInitializing) =>
        !hasCoreWebView2 && !isInitializing;

    private async Task EnsureSubviewInitializedAsync()
    {
        if (_subviewWebView.CoreWebView2 is not null) return;
        if (_subviewInitTask is { } inFlight)
        {
            await inFlight;
            return;
        }

        _subviewInitTask = InitializeSubviewCoreAsync();
        try
        {
            await _subviewInitTask;
        }
        finally
        {
            _subviewInitTask = null;
        }
    }

    private async Task InitializeSubviewCoreAsync()
    {
        if (_subviewWebView.CoreWebView2 is not null) return;
        var env = ActiveWebView?.CoreWebView2?.Environment;
        if (env is null)
        {
            var profileDir = _accountsState.GetProfileDirectory(_config, _accountsState.ActiveAccount);
            Directory.CreateDirectory(profileDir);
            env = await CoreWebView2Environment.CreateWithOptionsAsync(null, profileDir, null);
        }

        await _subviewWebView.EnsureCoreWebView2Async(env);
        if (_subviewWebView.CoreWebView2 is { } subCore)
        {
            ConfigureCoreWebView(subCore, _accountsState.ActiveAccountId, isSubview: true);
            ApplyZoomToWebView(_subviewWebView);
        }
    }

    private void OpenSubview(string uri)
    {
        _ = OpenSubviewAsync(uri);
    }

    private async Task OpenSubviewAsync(string uri)
    {
        await EnsureSubviewInitializedAsync();
        if (_isClosing) return;
        _subviewWebView.Source = new Uri(uri);
        _subviewWebView.Visibility = Visibility.Visible;
        _backButton.Visibility = Visibility.Visible;
    }

    private void CloseSubview()
    {
        _subviewWebView.Visibility = Visibility.Collapsed;
        _backButton.Visibility = Visibility.Collapsed;
        _subviewWebView.Source = new Uri("about:blank");
    }

    private void HandleWebMessage(string accountId, string rawJson)
    {
        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            var root = doc.RootElement;
            if (!root.TryGetProperty("type", out var typeProp)) return;
            var type = typeProp.GetString();
            var account = _accountsState.Accounts.Find(a => a.Id == accountId);

            if (type == "title_changed" && root.TryGetProperty("payload", out var payload))
            {
                var title = payload.TryGetProperty("title", out var t) ? t.GetString() : null;
                if (_config.Kind == AppKind.Mail && account is not null)
                {
                    var nextUnread = ThemeAndBadgeHelper.ParseUnreadCountFromTitle(title) ?? 0;
                    if (nextUnread != account.UnreadCount)
                    {
                        account.UnreadCount = nextUnread;
                        AccountsStore.Save(_config, _accountsState);
                        RefreshAccountSwitcher();
                        UpdateUnreadBadge();
                    }
                }
            }
            else if (type == "theme_changed" && accountId == _accountsState.ActiveAccountId && root.TryGetProperty("payload", out var themePayload))
            {
                var bgStr = themePayload.TryGetProperty("backgroundColor", out var b) ? b.GetString() : null;
                if (TitleBarEffectsController.TryParseCssRgb(bgStr, out var bgColor))
                {
                    var lum = (0.299 * bgColor.R + 0.587 * bgColor.G + 0.114 * bgColor.B) / 255.0;
                    _titleBarEffects.ApplyColors(_titleBarEffects.GetFixedColor(isDark: lum < 0.55), animate: true);
                }
            }
            else if (type == "account_detected" && account is not null && root.TryGetProperty("payload", out var accPayload))
            {
                var email = accPayload.TryGetProperty("email", out var ep) ? ep.GetString() : null;
                var avatarUrl = accPayload.TryGetProperty("avatarUrl", out var ap) ? ap.GetString() : null;
                var changed = false;
                if (!string.IsNullOrWhiteSpace(email) && !string.Equals(account.Email, email, StringComparison.OrdinalIgnoreCase))
                {
                    account.Email = email;
                    changed = true;
                }
                if (!string.IsNullOrWhiteSpace(avatarUrl) && !string.Equals(account.AvatarUrl, avatarUrl, StringComparison.Ordinal))
                {
                    account.AvatarUrl = avatarUrl;
                    changed = true;
                }
                if (changed)
                {
                    AccountsStore.Save(_config, _accountsState);
                    RefreshAccountSwitcher();
                }
                if (!string.IsNullOrWhiteSpace(account.AvatarUrl))
                {
                    _ = Task.Run(async () =>
                    {
                        if (await TitleBarAccountStack.EnsureAvatarCachedAsync(_config, account))
                        {
                            DispatcherQueue.TryEnqueue(() =>
                            {
                                _avatarStack.InvalidateAvatarCache(_config, account.Id);
                                RefreshAccountSwitcher(forceRebuild: true);
                            });
                        }
                    });
                }
            }
            else if (type == "web_notification" && root.TryGetProperty("payload", out var notifPayload))
            {
                if (!_accountsState.NotificationsEnabled) return;
                var nTitle = notifPayload.TryGetProperty("title", out var nt) ? nt.GetString() ?? _config.Title : _config.Title;
                var nBody = notifPayload.TryGetProperty("body", out var nb) ? nb.GetString() ?? "" : "";
                ToastBridge.ShowNotification(_config, nTitle, nBody, account?.DisplayLabel, () => DispatcherQueue.TryEnqueue(FocusMainWindow));
            }
        }
        catch
        {
            // Ignore malformed bridge messages
        }
    }
}
