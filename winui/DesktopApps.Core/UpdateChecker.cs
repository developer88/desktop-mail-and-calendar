using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.Json;
using System.Threading.Tasks;

namespace DesktopApps.Core;

public sealed record UpdateCheckResult(
    bool UpdateAvailable,
    string LatestVersion,
    string? ReleaseUrl,
    string? DownloadUrl,
    string? ExpectedSha256,
    string? StagedInstallerPath = null,
    string? Error = null
);

public static class UpdateChecker
{
    private const string ReleasesLatestApiUrl = "https://api.github.com/repos/developer88/desktop-mail-and-calendar/releases/latest";
    private const string ReleasesListApiUrl = "https://api.github.com/repos/developer88/desktop-mail-and-calendar/releases?per_page=10";
    internal const long MaxSumsBytes = 1 * 1024 * 1024;
    internal const long MaxInstallerBytes = 512 * 1024 * 1024;

    private static readonly HttpClient Http = new()
    {
        Timeout = TimeSpan.FromSeconds(30),
    };

    static UpdateChecker()
    {
        Http.DefaultRequestHeaders.UserAgent.ParseAdd("DesktopMailAndCalendar-Updater/1.0");
        Http.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
    }

    public static bool IsPrereleaseVersion(string? version)
    {
        if (string.IsNullOrWhiteSpace(version)) return false;
        var core = version.Trim().TrimStart('v', 'V').Split('+')[0];
        return core.Contains('-', StringComparison.Ordinal);
    }

    public static JsonElement? SelectLatestRelease(JsonElement root, bool includePrereleases)
    {
        if (root.ValueKind == JsonValueKind.Object)
        {
            return root;
        }
        if (root.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        JsonElement? bestRelease = null;
        string? bestVersion = null;
        foreach (var item in root.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) continue;
            if (item.TryGetProperty("draft", out var draftProp) && draftProp.ValueKind == JsonValueKind.True) continue;
            var isPre = item.TryGetProperty("prerelease", out var preProp) && preProp.ValueKind == JsonValueKind.True;
            if (isPre && !includePrereleases) continue;

            var tag = item.TryGetProperty("tag_name", out var tagProp) ? tagProp.GetString() ?? "" : "";
            var version = tag.TrimStart('v', 'V');
            if (string.IsNullOrWhiteSpace(version)) continue;

            if (bestVersion is null || IsNewerVersion(version, bestVersion))
            {
                bestVersion = version;
                bestRelease = item;
            }
        }
        return bestRelease;
    }

    public static async Task<UpdateCheckResult> CheckForUpdatesAsync(DesktopAppConfig config, string currentVersion, bool stageInstaller = true)
    {
        try
        {
            var includePrereleases = IsPrereleaseVersion(currentVersion);
            var apiUrl = includePrereleases ? ReleasesListApiUrl : ReleasesLatestApiUrl;
            using var resp = await Http.GetAsync(apiUrl);
            if (!resp.IsSuccessStatusCode)
            {
                return new UpdateCheckResult(false, currentVersion, null, null, null, Error: $"HTTP {(int)resp.StatusCode}");
            }

            await using var stream = await resp.Content.ReadAsStreamAsync();
            using var doc = await JsonDocument.ParseAsync(stream);
            var selected = SelectLatestRelease(doc.RootElement, includePrereleases);
            if (selected is null)
            {
                CleanupStaleStagedInstallers(config);
                return new UpdateCheckResult(false, currentVersion, null, null, null);
            }
            var root = selected.Value;

            var tag = root.TryGetProperty("tag_name", out var tagProp) ? tagProp.GetString() ?? "" : "";
            var htmlUrl = root.TryGetProperty("html_url", out var htmlProp)
                ? htmlProp.GetString()
                : "https://github.com/developer88/desktop-mail-and-calendar/releases/latest";
            var latest = tag.TrimStart('v', 'V');
            if (string.IsNullOrWhiteSpace(latest) || !IsNewerVersion(latest, currentVersion))
            {
                CleanupStaleStagedInstallers(config);
                return new UpdateCheckResult(false, string.IsNullOrWhiteSpace(latest) ? currentVersion : latest, htmlUrl, null, null);
            }

            var expectedAsset = config.Kind == AppKind.Mail ? "desktop-mail-setup.exe" : "desktop-calendar-setup.exe";
            string? assetUrl = null;
            string? sumsUrl = null;

            if (root.TryGetProperty("assets", out var assets) && assets.ValueKind == JsonValueKind.Array)
            {
                foreach (var asset in assets.EnumerateArray())
                {
                    var name = asset.TryGetProperty("name", out var np) ? np.GetString() : null;
                    var url = asset.TryGetProperty("browser_download_url", out var up) ? up.GetString() : null;
                    if (!IsHttpsUrl(url)) continue;
                    if (string.Equals(name, expectedAsset, StringComparison.OrdinalIgnoreCase))
                    {
                        assetUrl = url;
                    }
                    else if (string.Equals(name, "SHA256SUMS.txt", StringComparison.OrdinalIgnoreCase))
                    {
                        sumsUrl = url;
                    }
                }
            }

            string? sha256 = null;
            if (!string.IsNullOrWhiteSpace(sumsUrl))
            {
                var sumsText = await FetchBoundedTextAsync(sumsUrl, MaxSumsBytes);
                if (!string.IsNullOrEmpty(sumsText))
                {
                    sha256 = ParseSha256ForAsset(sumsText, expectedAsset);
                }
            }

            string? stagedPath = null;
            if (stageInstaller && !string.IsNullOrWhiteSpace(assetUrl) && !string.IsNullOrWhiteSpace(sha256))
            {
                stagedPath = await TryDownloadAndVerifyInstallerAsync(config, latest, assetUrl, sha256);
            }

            var hasVerifiedAsset = !string.IsNullOrWhiteSpace(assetUrl) && !string.IsNullOrWhiteSpace(sha256);
            return new UpdateCheckResult(
                UpdateAvailable: hasVerifiedAsset,
                LatestVersion: latest,
                ReleaseUrl: htmlUrl,
                DownloadUrl: hasVerifiedAsset ? assetUrl : null,
                ExpectedSha256: sha256,
                StagedInstallerPath: stagedPath);
        }
        catch (Exception ex)
        {
            return new UpdateCheckResult(false, currentVersion, null, null, null, Error: ex.Message);
        }
    }

    private static async Task<string?> TryDownloadAndVerifyInstallerAsync(
        DesktopAppConfig config,
        string version,
        string downloadUrl,
        string expectedSha256)
    {
        try
        {
            if (!IsHttpsUrl(downloadUrl))
            {
                return null;
            }

            var updatesDir = Path.Combine(config.DataDirectory, "updates");
            Directory.CreateDirectory(updatesDir);
            var stem = config.Kind == AppKind.Mail ? "desktop-mail-setup" : "desktop-calendar-setup";
            var destPath = Path.Combine(updatesDir, $"{stem}-v{version}.exe");

            if (File.Exists(destPath) && HasPeMzHeader(destPath) && await VerifyFileSha256Async(destPath, expectedSha256))
            {
                CleanupStaleStagedInstallers(config, destPath);
                return destPath;
            }

            var tmpPath = destPath + ".part";
            using (var resp = await Http.GetAsync(downloadUrl, HttpCompletionOption.ResponseHeadersRead))
            {
                resp.EnsureSuccessStatusCode();
                if (resp.Content.Headers.ContentLength is long contentLength && contentLength > MaxInstallerBytes)
                {
                    return null;
                }

                await using var netStream = await resp.Content.ReadAsStreamAsync();
                await using var fileStream = File.Create(tmpPath);
                await CopyWithLimitAsync(netStream, fileStream, MaxInstallerBytes);
            }

            if (!HasPeMzHeader(tmpPath) || !await VerifyFileSha256Async(tmpPath, expectedSha256))
            {
                try { File.Delete(tmpPath); } catch { }
                return null;
            }

            File.Move(tmpPath, destPath, overwrite: true);
            CleanupStaleStagedInstallers(config, destPath);
            return destPath;
        }
        catch
        {
            return null;
        }
    }

    public static bool IsHttpsUrl(string? url)
    {
        return !string.IsNullOrWhiteSpace(url)
            && Uri.TryCreate(url, UriKind.Absolute, out var uri)
            && string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase);
    }

    public static void CleanupStaleStagedInstallers(DesktopAppConfig config, string? keepPath = null)
    {
        try
        {
            var updatesDir = Path.Combine(config.DataDirectory, "updates");
            if (!Directory.Exists(updatesDir)) return;

            var normalizedKeep = string.IsNullOrWhiteSpace(keepPath) ? null : Path.GetFullPath(keepPath);
            foreach (var file in Directory.EnumerateFiles(updatesDir, "desktop-*-setup-v*"))
            {
                var full = Path.GetFullPath(file);
                if (normalizedKeep is not null && string.Equals(full, normalizedKeep, StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }
                if (file.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)
                    || file.EndsWith(".part", StringComparison.OrdinalIgnoreCase))
                {
                    try { File.Delete(full); } catch { }
                }
            }
        }
        catch
        {
            // Best-effort cleanup
        }
    }

    private static async Task<string?> FetchBoundedTextAsync(string url, long maxBytes)
    {
        if (!IsHttpsUrl(url)) return null;
        using var resp = await Http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead);
        if (!resp.IsSuccessStatusCode) return null;
        if (resp.Content.Headers.ContentLength is long len && len > maxBytes) return null;

        await using var netStream = await resp.Content.ReadAsStreamAsync();
        using var ms = new MemoryStream();
        await CopyWithLimitAsync(netStream, ms, maxBytes);
        return System.Text.Encoding.UTF8.GetString(ms.ToArray());
    }

    private static async Task CopyWithLimitAsync(Stream source, Stream destination, long maxBytes)
    {
        var buffer = new byte[81920];
        long total = 0;
        while (true)
        {
            var read = await source.ReadAsync(buffer);
            if (read == 0) break;
            total += read;
            if (total > maxBytes)
            {
                throw new IOException($"Download exceeded maximum allowed size of {maxBytes} bytes.");
            }
            await destination.WriteAsync(buffer.AsMemory(0, read));
        }
    }

    public static bool LaunchStagedUpdateInstaller(string installerPath)
    {
        try
        {
            if (!File.Exists(installerPath) || !HasPeMzHeader(installerPath)) return false;
            Process.Start(new ProcessStartInfo(installerPath, "/S /RELAUNCH")
            {
                UseShellExecute = true,
            });
            return true;
        }
        catch
        {
            return false;
        }
    }

    public static bool HasPeMzHeader(string filePath)
    {
        try
        {
            var info = new FileInfo(filePath);
            if (!info.Exists || info.Length < 1024) return false;
            using var fs = File.OpenRead(filePath);
            Span<byte> magic = stackalloc byte[2];
            return fs.Read(magic) == 2 && magic[0] == 0x4D && magic[1] == 0x5A;
        }
        catch
        {
            return false;
        }
    }

    public static bool IsNewerVersion(string candidate, string current)
    {
        static (int[] Core, string[]? Pre) ParseSemVer(string raw)
        {
            var t = (raw ?? string.Empty).Trim().TrimStart('v', 'V').Split('+')[0];
            var dash = t.IndexOf('-');
            var coreStr = dash >= 0 ? t[..dash] : t;
            var preStr = dash >= 0 && dash + 1 < t.Length ? t[(dash + 1)..] : null;
            var coreSegs = coreStr.Split('.');
            var nums = new int[coreSegs.Length];
            for (var i = 0; i < coreSegs.Length; i++)
            {
                int.TryParse(coreSegs[i], out nums[i]);
            }
            return (nums, preStr?.Split('.'));
        }

        var (c1, p1) = ParseSemVer(candidate);
        var (c2, p2) = ParseSemVer(current);
        var len = Math.Max(c1.Length, c2.Length);
        for (var i = 0; i < len; i++)
        {
            var a = i < c1.Length ? c1[i] : 0;
            var b = i < c2.Length ? c2[i] : 0;
            if (a > b) return true;
            if (a < b) return false;
        }

        if (p1 is null && p2 is not null) return true; // 1.0.0 > 1.0.0-rc3
        if (p1 is not null && p2 is null) return false; // 1.0.0-rc3 < 1.0.0
        if (p1 is null || p2 is null) return false;

        var min = Math.Min(p1.Length, p2.Length);
        for (var i = 0; i < min; i++)
        {
            var cmp = string.Compare(p1[i], p2[i], StringComparison.OrdinalIgnoreCase);
            if (int.TryParse(p1[i], out var n1) && int.TryParse(p2[i], out var n2))
            {
                cmp = n1.CompareTo(n2);
            }
            if (cmp > 0) return true;
            if (cmp < 0) return false;
        }
        return p1.Length > p2.Length;
    }

    public static string? ParseSha256ForAsset(string sumsText, string assetName)
    {
        foreach (var line in sumsText.Split('\n', StringSplitOptions.RemoveEmptyEntries))
        {
            var trimmed = line.Trim();
            if (trimmed.StartsWith('#')) continue;
            var parts = trimmed.Split([' ', '\t'], StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length < 2) continue;
            var hash = parts[0];
            var name = parts[1].TrimStart('*', '.', '/');
            if (string.Equals(name, assetName, StringComparison.OrdinalIgnoreCase)
                && hash.Length == 64
                && IsHexString(hash))
            {
                return hash.ToLowerInvariant();
            }
        }
        return null;
    }

    private static bool IsHexString(string value)
    {
        foreach (var c in value)
        {
            if (!Uri.IsHexDigit(c)) return false;
        }
        return true;
    }

    public static async Task<bool> VerifyFileSha256Async(string filePath, string expectedSha256)
    {
        await using var fs = File.OpenRead(filePath);
        var hash = await SHA256.HashDataAsync(fs);
        var actual = Convert.ToHexString(hash).ToLowerInvariant();
        return string.Equals(actual, expectedSha256.Trim().ToLowerInvariant(), StringComparison.OrdinalIgnoreCase);
    }
}
