using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace DesktopApps.Core;

public sealed class AccountInfo
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = "default";

    [JsonPropertyName("email")]
    public string? Email { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("avatar_url")]
    public string? AvatarUrl { get; set; }

    [JsonPropertyName("unread_count")]
    public uint UnreadCount { get; set; }

    [JsonPropertyName("profile_subdir")]
    public string? ProfileSubdir { get; set; }

    public string DisplayLabel =>
        !string.IsNullOrWhiteSpace(Email) ? Email
        : !string.IsNullOrWhiteSpace(Name) ? Name
        : Id == "default" ? "Account 1" : Id;

    public string GetDisplayLabel(int index) =>
        !string.IsNullOrWhiteSpace(Email) ? Email
        : !string.IsNullOrWhiteSpace(Name) ? Name
        : $"Account {index + 1}";

    public string? GetSubtitle(int index)
    {
        if (string.IsNullOrWhiteSpace(Email))
        {
            return "Sign in to sync this account";
        }
        var label = GetDisplayLabel(index);
        if (!string.IsNullOrWhiteSpace(Name) &&
            !string.Equals(Name.Trim(), label.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return Name.Trim();
        }
        return null;
    }

    public string GetInitials(int index)
    {
        var raw = !string.IsNullOrWhiteSpace(Email) ? Email.Trim()
            : !string.IsNullOrWhiteSpace(Name) ? Name.Trim()
            : null;
        if (!string.IsNullOrEmpty(raw))
        {
            return raw.Length >= 2 ? raw[..2].ToUpperInvariant() : raw.ToUpperInvariant();
        }
        return $"A{index + 1}";
    }

    public static AccountInfo DefaultAccount() => new() { Id = "default" };
}

public sealed class AccountsState
{
    [JsonPropertyName("active_account_id")]
    public string ActiveAccountId { get; set; } = "default";

    [JsonPropertyName("accounts")]
    public List<AccountInfo> Accounts { get; set; } = [AccountInfo.DefaultAccount()];

    [JsonPropertyName("notifications_enabled")]
    public bool NotificationsEnabled { get; set; } = true;

    [JsonPropertyName("show_unread_badge")]
    public bool ShowUnreadBadge { get; set; } = true;

    [JsonPropertyName("global_hotkey_enabled")]
    public bool GlobalHotkeyEnabled { get; set; } = true;

    [JsonPropertyName("global_hotkey_shortcut")]
    public string? GlobalHotkeyShortcut { get; set; }

    [JsonPropertyName("tasks_hotkey_enabled")]
    public bool TasksHotkeyEnabled { get; set; } = true;

    [JsonPropertyName("tasks_hotkey_shortcut")]
    public string? TasksHotkeyShortcut { get; set; }

    [JsonPropertyName("perm_mic")]
    public bool PermMic { get; set; }

    [JsonPropertyName("perm_camera")]
    public bool PermCamera { get; set; }

    [JsonPropertyName("perm_location")]
    public bool PermLocation { get; set; }

    public AccountInfo ActiveAccount =>
        Accounts.FirstOrDefault(a => a.Id == ActiveAccountId) ?? Accounts[0];

    public uint TotalUnreadCount =>
        (uint)Accounts.Sum(a => (long)a.UnreadCount);

    public string EffectivePrimaryHotkey(AppKind kind) =>
        !string.IsNullOrWhiteSpace(GlobalHotkeyShortcut)
            ? GlobalHotkeyShortcut.Trim()
            : HotkeyParser.DefaultForApp(kind);

    public string EffectiveTasksHotkey() =>
        !string.IsNullOrWhiteSpace(TasksHotkeyShortcut)
            ? TasksHotkeyShortcut.Trim()
            : HotkeyParser.DefaultCalendarTasksHotkey;

    public string GetProfileDirectory(DesktopAppConfig config, AccountInfo account)
    {
        if (string.IsNullOrWhiteSpace(account.ProfileSubdir))
        {
            return Path.Combine(config.DataDirectory, "EBWebView");
        }

        var profilesRoot = Path.GetFullPath(Path.Combine(config.DataDirectory, "profiles"));
        var candidate = Path.GetFullPath(Path.Combine(config.DataDirectory, account.ProfileSubdir));
        if (IsStrictlyUnderDirectory(candidate, profilesRoot))
        {
            return candidate;
        }

        // Fall back safely inside profiles/ if ProfileSubdir was tampered with or traverses outside.
        var safeId = new string((account.Id ?? "account").Where(c => char.IsAsciiLetterOrDigit(c) || c == '-' || c == '_').ToArray());
        if (string.IsNullOrEmpty(safeId)) safeId = "account";
        return Path.Combine(profilesRoot, safeId);
    }

    public static bool IsStrictlyUnderDirectory(string? candidatePath, string? rootDirectory)
    {
        if (string.IsNullOrWhiteSpace(candidatePath) || string.IsNullOrWhiteSpace(rootDirectory))
        {
            return false;
        }

        try
        {
            var fullCandidate = Path.TrimEndingDirectorySeparator(Path.GetFullPath(candidatePath));
            var fullRoot = Path.TrimEndingDirectorySeparator(Path.GetFullPath(rootDirectory));
            var rootWithSep = fullRoot + Path.DirectorySeparatorChar;
            var comparison = OperatingSystem.IsWindows()
                ? StringComparison.OrdinalIgnoreCase
                : StringComparison.Ordinal;
            return fullCandidate.StartsWith(rootWithSep, comparison);
        }
        catch
        {
            return false;
        }
    }

    public AccountInfo AddAccount(string? email = null, string? name = null)
    {
        var id = $"acc-{Guid.NewGuid().ToString("N")[..8]}";
        var acc = new AccountInfo
        {
            Id = id,
            Email = email,
            Name = name,
            ProfileSubdir = Path.Combine("profiles", id),
        };
        Accounts.Add(acc);
        ActiveAccountId = id;
        return acc;
    }

    public bool RemoveAccount(string id) => RemoveAccount(id, out _);

    public bool RemoveAccount(string id, out bool wasActive)
    {
        wasActive = false;
        if (Accounts.Count <= 1) return false;
        var idx = Accounts.FindIndex(a => a.Id == id);
        if (idx < 0) return false;
        wasActive = ActiveAccountId == id;
        Accounts.RemoveAt(idx);
        if (wasActive)
        {
            ActiveAccountId = Accounts[0].Id;
        }
        return true;
    }

    public void ResetStoredPermissions()
    {
        NotificationsEnabled = true;
        ShowUnreadBadge = true;
        PermMic = false;
        PermCamera = false;
        PermLocation = false;
    }
}

public static class AccountsStore
{
    private static readonly object IoLock = new();

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
    };

    public static string GetStorePath(DesktopAppConfig config) =>
        Path.Combine(config.DataDirectory, "accounts.json");

    public static string GetBackupPath(DesktopAppConfig config) =>
        Path.Combine(config.DataDirectory, "accounts.json.bak");

    public static AccountsState Load(DesktopAppConfig config)
    {
        var path = GetStorePath(config);
        lock (IoLock)
        {
            var shouldBackupCorrupt = false;
            try
            {
                if (File.Exists(path))
                {
                    var json = File.ReadAllText(path);
                    var state = JsonSerializer.Deserialize<AccountsState>(json, JsonOptions);
                    if (state is not null && state.Accounts.Count > 0)
                    {
                        return state;
                    }
                    shouldBackupCorrupt = true;
                }
            }
            catch
            {
                shouldBackupCorrupt = File.Exists(path);
            }

            if (shouldBackupCorrupt)
            {
                TryBackupCorruptStore(path, GetBackupPath(config));
            }
        }

        return new AccountsState();
    }

    public static void Save(DesktopAppConfig config, AccountsState state)
    {
        var path = GetStorePath(config);
        var tmpPath = path + ".tmp";
        var json = JsonSerializer.Serialize(state, JsonOptions);
        var bytes = Encoding.UTF8.GetBytes(json);

        lock (IoLock)
        {
            Directory.CreateDirectory(config.DataDirectory);
            try
            {
                using (var fs = new FileStream(tmpPath, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    fs.Write(bytes, 0, bytes.Length);
                    fs.Flush(flushToDisk: true);
                }

                File.Move(tmpPath, path, overwrite: true);
            }
            catch
            {
                try
                {
                    if (File.Exists(tmpPath))
                    {
                        File.Delete(tmpPath);
                    }
                }
                catch
                {
                    // Best-effort cleanup of temp file
                }
                throw;
            }
        }
    }

    private static void TryBackupCorruptStore(string sourcePath, string backupPath)
    {
        try
        {
            File.Copy(sourcePath, backupPath, overwrite: true);
        }
        catch
        {
            // Best-effort backup before falling back to defaults
        }
    }
}
