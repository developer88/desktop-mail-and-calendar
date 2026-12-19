using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using System.Numerics;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading.Tasks;
using Microsoft.UI;
using Microsoft.UI.Text;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Markup;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Shapes;
using Windows.Storage.Streams;
using Windows.UI;

namespace DesktopApps.Core;

/// <summary>
/// Shared Jira-style overlapping account avatar stack used identically by Desktop Mail and Desktop Calendar.
/// Supports local avatar caching for instant, blink-free rendering and in-place active/unread updates.
/// </summary>
public sealed class TitleBarAccountStack : Grid
{
    internal const long MaxAvatarBytes = 2 * 1024 * 1024;
    private static readonly HttpClient AvatarHttpClient = CreateAvatarHttpClient();

    private static HttpClient CreateAvatarHttpClient()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd(DesktopAppConfig.DefaultEdgeUserAgent);
        return client;
    }

    private static readonly Color[] AvatarPalette =
    [
        Color.FromArgb(255, 0x25, 0x63, 0xEB),
        Color.FromArgb(255, 0x0D, 0x94, 0x88),
        Color.FromArgb(255, 0xEA, 0x58, 0x0C),
        Color.FromArgb(255, 0x7C, 0x3A, 0xED),
    ];

    private const string CleanButtonTemplateXaml =
        "<ControlTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' TargetType='Button'>" +
        "<ContentPresenter HorizontalAlignment='Center' VerticalAlignment='Center'/>" +
        "</ControlTemplate>";

    [ThreadStatic]
    private static ControlTemplate? _cachedCleanButtonTemplate;

    private static ControlTemplate GetCleanButtonTemplate()
    {
        return _cachedCleanButtonTemplate ??= (ControlTemplate)XamlReader.Load(CleanButtonTemplateXaml);
    }

    private readonly Dictionary<string, (Ellipse AccentRing, Ellipse UnreadDot, Button Btn)> _itemRefs = new();
    private readonly Dictionary<string, (DateTime LastWriteUtc, BitmapImage Image)> _avatarBitmapCache = new(StringComparer.OrdinalIgnoreCase);
    private readonly HashSet<string> _avatarLoadsInFlight = new(StringComparer.OrdinalIgnoreCase);
    private string? _lastStateSig;
    private string? _lastStructureSig;

    public TitleBarAccountStack()
    {
        VerticalAlignment = VerticalAlignment.Center;
        HorizontalAlignment = HorizontalAlignment.Left;
        Margin = new Thickness(2, 0, 6, 0);
    }

    public static string ComputeStateSignature(AccountsState state, AppKind kind, bool isDarkBar)
    {
        if (state.Accounts.Count <= 1) return "collapsed";
        var parts = new List<string>(state.Accounts.Count + 2)
        {
            isDarkBar ? "dark" : "light",
            state.ActiveAccountId
        };
        for (var i = 0; i < state.Accounts.Count; i++)
        {
            var a = state.Accounts[i];
            var unread = (kind == AppKind.Mail && a.UnreadCount > 0) ? a.UnreadCount.ToString() : "0";
            parts.Add($"{a.Id}|{a.Email}|{a.Name}|{a.AvatarUrl}|{unread}");
        }
        return string.Join(";", parts);
    }

    public static string ComputeStructureSignature(AccountsState state, bool isDarkBar)
    {
        if (state.Accounts.Count <= 1) return "collapsed";
        var parts = new List<string>(state.Accounts.Count + 1) { isDarkBar ? "dark" : "light" };
        for (var i = 0; i < state.Accounts.Count; i++)
        {
            var a = state.Accounts[i];
            parts.Add($"{a.Id}|{a.Email}|{a.Name}|{a.AvatarUrl}");
        }
        return string.Join(";", parts);
    }

    public static string GetCachedAvatarPath(DesktopAppConfig config, string accountId)
    {
        var dir = System.IO.Path.Combine(config.DataDirectory, "avatars");
        Directory.CreateDirectory(dir);
        return System.IO.Path.Combine(dir, $"{accountId}.img");
    }

    public static bool IsAllowedAvatarUrl(string? url, out Uri? uri)
    {
        uri = null;
        if (string.IsNullOrWhiteSpace(url)) return false;
        if (Uri.TryCreate(url, UriKind.Absolute, out var parsed)
            && string.Equals(parsed.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(parsed.Host))
        {
            uri = parsed;
            return true;
        }
        return false;
    }

    public static async Task<bool> EnsureAvatarCachedAsync(DesktopAppConfig config, AccountInfo account)
    {
        if (!IsAllowedAvatarUrl(account.AvatarUrl, out var uri) || uri is null)
        {
            return false;
        }

        try
        {
            using var resp = await AvatarHttpClient.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead);
            if (!resp.IsSuccessStatusCode) return false;
            if (resp.Content.Headers.ContentLength is long contentLength && contentLength > MaxAvatarBytes)
            {
                return false;
            }

            await using var netStream = await resp.Content.ReadAsStreamAsync();
            using var ms = new MemoryStream();
            var buffer = new byte[16384];
            long total = 0;
            while (true)
            {
                var read = await netStream.ReadAsync(buffer);
                if (read == 0) break;
                total += read;
                if (total > MaxAvatarBytes) return false;
                ms.Write(buffer, 0, read);
            }

            var bytes = ms.ToArray();
            if (bytes.Length < 64 || !IsOpaqueAvatarImage(bytes)) return false;
            var path = GetCachedAvatarPath(config, account.Id);
            await File.WriteAllBytesAsync(path, bytes);
            return true;
        }
        catch
        {
            return false;
        }
    }

    /// <summary>
    /// Rejects decorative transparent-center ring overlays (e.g. gstatic ring PNGs)
    /// so only actual opaque avatar photos are cached and rendered.
    /// </summary>
    public static bool IsOpaqueAvatarImage(byte[] bytes)
    {
        if (bytes.Length < 64) return false;
        try
        {
            using var ms = new MemoryStream(bytes, writable: false);
            using var img = System.Drawing.Bitmap.FromStream(ms, useEmbeddedColorManagement: false, validateImageData: false);
            if (img is not System.Drawing.Bitmap bmp || bmp.Width < 4 || bmp.Height < 4) return false;
            var center = bmp.GetPixel(bmp.Width / 2, bmp.Height / 2);
            return center.A >= 128;
        }
        catch
        {
            return false;
        }
    }

    public void InvalidateAvatarCache(DesktopAppConfig config, string accountId)
    {
        var path = GetCachedAvatarPath(config, accountId);
        _avatarBitmapCache.Remove(path);
        _avatarLoadsInFlight.Remove(path);
    }

    private BitmapImage? TryGetCachedAvatarBitmap(string cachedPath)
    {
        if (_avatarBitmapCache.TryGetValue(cachedPath, out var cached))
        {
            return cached.Image;
        }
        return null;
    }

    private void QueueAvatarLoadAsync(string cachedPath, Image targetImage, Border targetBorder)
    {
        if (!_avatarLoadsInFlight.Add(cachedPath))
        {
            return;
        }

        var dispatcher = DispatcherQueue;
        _ = Task.Run(() =>
        {
            try
            {
                if (!File.Exists(cachedPath))
                {
                    dispatcher?.TryEnqueue(() =>
                    {
                        _avatarLoadsInFlight.Remove(cachedPath);
                        _avatarBitmapCache.Remove(cachedPath);
                    });
                    return;
                }

                var lastWriteUtc = File.GetLastWriteTimeUtc(cachedPath);
                var bytes = File.ReadAllBytes(cachedPath);
                if (bytes.Length < 64 || !IsOpaqueAvatarImage(bytes))
                {
                    try { File.Delete(cachedPath); } catch { }
                    dispatcher?.TryEnqueue(() =>
                    {
                        _avatarLoadsInFlight.Remove(cachedPath);
                        _avatarBitmapCache.Remove(cachedPath);
                    });
                    return;
                }

                if (dispatcher is null)
                {
                    _avatarLoadsInFlight.Remove(cachedPath);
                    return;
                }

                dispatcher.TryEnqueue(async () =>
                {
                    try
                    {
                        using var ras = new InMemoryRandomAccessStream();
                        await ras.WriteAsync(bytes.AsBuffer());
                        ras.Seek(0);
                        var bmp = new BitmapImage
                        {
                            DecodePixelWidth = 48,
                            DecodePixelHeight = 48,
                        };
                        await bmp.SetSourceAsync(ras);
                        _avatarBitmapCache[cachedPath] = (lastWriteUtc, bmp);
                        targetImage.Source = bmp;
                        targetBorder.Visibility = Visibility.Visible;
                    }
                    catch
                    {
                        // Ignore corrupt/unreadable cache file and fall back to initials
                    }
                    finally
                    {
                        _avatarLoadsInFlight.Remove(cachedPath);
                    }
                });
            }
            catch
            {
                dispatcher?.TryEnqueue(() => _avatarLoadsInFlight.Remove(cachedPath));
            }
        });
    }

    public void Refresh(
        DesktopAppConfig config,
        AccountsState state,
        bool isDarkBar,
        Action<string> onSwitchAccount,
        bool forceRebuild = false)
    {
        var sig = ComputeStateSignature(state, config.Kind, isDarkBar);
        if (!forceRebuild && string.Equals(_lastStateSig, sig, StringComparison.Ordinal))
        {
            return;
        }
        _lastStateSig = sig;

        var structSig = ComputeStructureSignature(state, isDarkBar);
        if (!forceRebuild
            && string.Equals(_lastStructureSig, structSig, StringComparison.Ordinal)
            && state.Accounts.Count > 1
            && _itemRefs.Count == state.Accounts.Count)
        {
            for (var i = 0; i < state.Accounts.Count; i++)
            {
                var acc = state.Accounts[i];
                if (_itemRefs.TryGetValue(acc.Id, out var refs))
                {
                    var isActive = acc.Id == state.ActiveAccountId;
                    var hasUnread = config.Kind == AppKind.Mail && acc.UnreadCount > 0;
                    refs.AccentRing.Opacity = isActive ? 1.0 : 0.0;
                    refs.UnreadDot.Visibility = hasUnread ? Visibility.Visible : Visibility.Collapsed;
                    var unreadTip = hasUnread ? $" ({acc.UnreadCount} unread)" : "";
                    ToolTipService.SetToolTip(refs.Btn, $"{acc.DisplayLabel}{unreadTip}");
                }
            }
            return;
        }

        _lastStructureSig = structSig;
        _itemRefs.Clear();
        Children.Clear();

        if (state.Accounts.Count <= 1)
        {
            Visibility = Visibility.Collapsed;
            return;
        }

        Visibility = Visibility.Visible;
        var ringSeparator = isDarkBar ? Color.FromArgb(255, 0x24, 0x24, 0x24) : Colors.White;

        // Exact RC3 shell.css proportions:
        // 22x22 avatar, 1.5px separator (25x25), 1.75px active/hover ring (28x28) inside 30x30 box, -5px Jira overlap (stepPx = 17).
        const int boxPx = 30;
        const int stepPx = 17;
        Width = boxPx + (state.Accounts.Count - 1) * stepPx;
        Height = boxPx;

        var cleanBtnTemplate = GetCleanButtonTemplate();

        for (var i = state.Accounts.Count - 1; i >= 0; i--)
        {
            var acc = state.Accounts[i];
            var initials = acc.GetInitials(i);
            var isActive = acc.Id == state.ActiveAccountId;
            var hasUnread = config.Kind == AppKind.Mail && acc.UnreadCount > 0;

            var avatarContent = new Grid
            {
                Width = boxPx,
                Height = boxPx,
            };

            var accentRing = new Ellipse
            {
                Width = 27,
                Height = 27,
                Stroke = new SolidColorBrush(FluentStyles.Win11Blue),
                StrokeThickness = 1.75,
                Opacity = isActive ? 1.0 : 0.0,
                OpacityTransition = new ScalarTransition { Duration = TimeSpan.FromMilliseconds(150) },
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
            };
            avatarContent.Children.Add(accentRing);

            avatarContent.Children.Add(new Ellipse
            {
                Width = 24,
                Height = 24,
                Fill = new SolidColorBrush(ringSeparator),
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
            });

            avatarContent.Children.Add(new Ellipse
            {
                Width = 21,
                Height = 21,
                Fill = new SolidColorBrush(AvatarPalette[i % AvatarPalette.Length]),
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
            });

            avatarContent.Children.Add(new TextBlock
            {
                Text = initials,
                FontSize = 9.5,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(Colors.White),
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
            });

            var cachedPath = GetCachedAvatarPath(config, acc.Id);
            var cachedBmp = TryGetCachedAvatarBitmap(cachedPath);
            var avatarImage = new Image
            {
                Source = cachedBmp,
                Stretch = Stretch.UniformToFill,
            };
            var avatarBorder = new Border
            {
                Width = 21,
                Height = 21,
                CornerRadius = new CornerRadius(10.5),
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
                Visibility = cachedBmp is not null ? Visibility.Visible : Visibility.Collapsed,
                Child = avatarImage,
            };
            avatarContent.Children.Add(avatarBorder);
            if (cachedBmp is null && !string.IsNullOrWhiteSpace(acc.AvatarUrl))
            {
                QueueAvatarLoadAsync(cachedPath, avatarImage, avatarBorder);
            }

            var dot = new Ellipse
            {
                Width = 7,
                Height = 7,
                Fill = new SolidColorBrush(Color.FromArgb(255, 0xEB, 0x40, 0x34)),
                Stroke = new SolidColorBrush(ringSeparator),
                StrokeThickness = 1.5,
                HorizontalAlignment = HorizontalAlignment.Right,
                VerticalAlignment = VerticalAlignment.Top,
                Margin = new Thickness(0, 3, 3, 0),
                Visibility = hasUnread ? Visibility.Visible : Visibility.Collapsed,
            };
            Canvas.SetZIndex(dot, 10);
            avatarContent.Children.Add(dot);

            var btn = new Button
            {
                Content = avatarContent,
                Template = cleanBtnTemplate,
                TranslationTransition = new Vector3Transition { Duration = TimeSpan.FromMilliseconds(150) },
                Width = boxPx,
                Height = boxPx,
                MinWidth = 0,
                MinHeight = 0,
                Padding = new Thickness(0),
                BorderThickness = new Thickness(0),
                CornerRadius = new CornerRadius(0),
                HorizontalAlignment = HorizontalAlignment.Left,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(i * stepPx, 0, 0, 0),
            };
            FluentStyles.ApplyButtonStateBrushes(btn, Colors.Transparent, Colors.Transparent, Colors.Transparent, Colors.White, Colors.White, Colors.Transparent, Colors.Transparent);
            var baseZ = 20 - i;
            Canvas.SetZIndex(btn, baseZ);
            var id = acc.Id;
            btn.PointerEntered += (_, _) =>
            {
                accentRing.Opacity = 1.0;
                btn.Translation = new Vector3(0f, -1.5f, 0f);
                Canvas.SetZIndex(btn, 50);
            };
            btn.PointerExited += (_, _) =>
            {
                var currentlyActive = id == state.ActiveAccountId;
                accentRing.Opacity = currentlyActive ? 1.0 : 0.0;
                btn.Translation = Vector3.Zero;
                Canvas.SetZIndex(btn, baseZ);
            };
            btn.Click += (_, _) => onSwitchAccount(id);

            var unreadTip = hasUnread ? $" ({acc.UnreadCount} unread)" : "";
            ToolTipService.SetToolTip(btn, $"{acc.DisplayLabel}{unreadTip}");
            _itemRefs[id] = (accentRing, dot, btn);
            Children.Add(btn);
        }
    }
}
