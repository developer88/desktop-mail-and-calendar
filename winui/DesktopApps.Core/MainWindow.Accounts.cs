using System;
using System.IO;
using System.Threading.Tasks;
using Microsoft.UI;
using Microsoft.UI.Xaml;

namespace DesktopApps.Core;

public sealed partial class MainWindow
{
    private void RefreshAccountSwitcher(bool forceRebuild = false)
    {
        _avatarStack.Refresh(
            _config,
            _accountsState,
            _currentTitleBarFg == Colors.White,
            SwitchAccount,
            forceRebuild);
    }

    private void SwitchAccount(string accountId)
    {
        if (_accountsState.ActiveAccountId == accountId) return;
        _accountsState.ActiveAccountId = accountId;
        AccountsStore.Save(_config, _accountsState);
        ApplyActiveAccountVisuals(accountId);
        _ = ActivateAccountWebViewAsync(accountId);
    }

    private void RemoveAccount(string accountId)
    {
        var removedAccount = _accountsState.Accounts.Find(a => a.Id == accountId);
        if (!_accountsState.RemoveAccount(accountId, out var wasActive)) return;
        AccountsStore.Save(_config, _accountsState);

        _avatarStack.InvalidateAvatarCache(_config, accountId);
        if (_accountWebViews.Remove(accountId, out var removedWv))
        {
            _webViewHost.Children.Remove(removedWv);
            try
            {
                removedWv.Close();
            }
            catch
            {
                // Ignore disposal errors on already-closed WebView2
            }
        }

        var avatarPath = TitleBarAccountStack.GetCachedAvatarPath(_config, accountId);
        var profileDir = removedAccount is not null && !string.IsNullOrWhiteSpace(removedAccount.ProfileSubdir)
            ? _accountsState.GetProfileDirectory(_config, removedAccount)
            : null;
        var profilesRoot = Path.Combine(_config.DataDirectory, "profiles");
        _ = CleanupRemovedAccountFilesAsync(avatarPath, profileDir, allowedProfilesRoot: profilesRoot);

        UpdateUnreadBadge();
        if (wasActive)
        {
            if (_subviewWebView.Visibility == Visibility.Visible)
            {
                CloseSubview();
            }
            ApplyActiveAccountVisuals(_accountsState.ActiveAccountId);
            _ = ActivateAccountWebViewAsync(_accountsState.ActiveAccountId);
        }
        else
        {
            RefreshAccountSwitcher();
        }
    }

    public static async Task CleanupRemovedAccountFilesAsync(
        string? avatarPath,
        string? profileDir,
        int maxAttempts = 6,
        int delayMs = 300,
        string? allowedProfilesRoot = null)
    {
        if (!string.IsNullOrWhiteSpace(avatarPath))
        {
            try
            {
                if (File.Exists(avatarPath)) File.Delete(avatarPath);
            }
            catch { }
        }

        if (string.IsNullOrWhiteSpace(profileDir) || !Directory.Exists(profileDir)) return;

        if (!string.IsNullOrWhiteSpace(allowedProfilesRoot)
            && !AccountsState.IsStrictlyUnderDirectory(profileDir, allowedProfilesRoot))
        {
            return;
        }

        for (var attempt = 0; attempt < maxAttempts; attempt++)
        {
            try
            {
                Directory.Delete(profileDir, recursive: true);
                return;
            }
            catch when (attempt < maxAttempts - 1)
            {
                await Task.Delay(delayMs).ConfigureAwait(false);
            }
            catch
            {
                return;
            }
        }
    }

    private void ApplyActiveAccountVisuals(string accountId)
    {
        RefreshAccountSwitcher();
    }

    private void AddNewAccount()
    {
        _accountsState.AddAccount();
        AccountsStore.Save(_config, _accountsState);
        RefreshAccountSwitcher();
        if (_config.Kind == AppKind.Mail)
        {
            _titleBarEffects.ApplyColors(_titleBarEffects.GetDefaultColor(), animate: false);
        }
        _ = ActivateAccountWebViewAsync(_accountsState.ActiveAccountId);
    }
}
