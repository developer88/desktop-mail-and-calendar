using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using System.Threading.Tasks;
using Microsoft.UI;
using Microsoft.UI.Text;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Shapes;
using Windows.UI;

namespace DesktopApps.Core;

/// <summary>
/// Shared Jira-style overlapping account avatar stack used identically by Desktop Mail and Desktop Calendar.
/// Supports local avatar caching for instant, blink-free rendering and in-place active/unread updates.
/// </summary>
public sealed class TitleBarAccountStack : Grid
{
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

    private readonly Dictionary<string, (Ellipse AccentRing, Ellipse UnreadDot, Button Btn)> _itemRefs = new();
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

    public static async Task<bool> EnsureAvatarCachedAsync(DesktopAppConfig config, AccountInfo account)
    {
        if (string.IsNullOrWhiteSpace(account.AvatarUrl)) return false;
        if (!Uri.TryCreate(account.AvatarUrl, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp))
        {
            return false;
        }

        try
        {
            var bytes = await AvatarHttpClient.GetByteArrayAsync(uri);
            if (bytes.Length < 64) return false;
            var path = GetCachedAvatarPath(config, account.Id);
            await File.WriteAllBytesAsync(path, bytes);
            return true;
        }
        catch
        {
            return false;
        }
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

        // Render in reverse order with explicit Margin offsets so account 0 sits cleanly ON TOP of account 1 (Jira stack)
        const int stepPx = 15;
        Width = 26 + (state.Accounts.Count - 1) * stepPx;
        Height = 26;

        for (var i = state.Accounts.Count - 1; i >= 0; i--)
        {
            var acc = state.Accounts[i];
            var initials = acc.GetInitials(i);
            var isActive = acc.Id == state.ActiveAccountId;
            var hasUnread = config.Kind == AppKind.Mail && acc.UnreadCount > 0;

            var avatarContent = new Grid
            {
                Width = 26,
                Height = 26,
            };

            var accentRing = new Ellipse
            {
                Width = 24,
                Height = 24,
                Stroke = new SolidColorBrush(FluentStyles.Win11Blue),
                StrokeThickness = 1.75,
                Opacity = isActive ? 1.0 : 0.0,
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
            };
            avatarContent.Children.Add(accentRing);

            avatarContent.Children.Add(new Ellipse
            {
                Width = 21,
                Height = 21,
                Fill = new SolidColorBrush(ringSeparator),
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
            });

            avatarContent.Children.Add(new Ellipse
            {
                Width = 18,
                Height = 18,
                Fill = new SolidColorBrush(AvatarPalette[i % AvatarPalette.Length]),
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
            });

            avatarContent.Children.Add(new TextBlock
            {
                Text = initials,
                FontSize = 8.5,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(Colors.White),
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
            });

            var cachedPath = GetCachedAvatarPath(config, acc.Id);
            Uri? imgUri = null;
            var isLocalCache = false;
            if (File.Exists(cachedPath))
            {
                imgUri = new Uri(cachedPath);
                isLocalCache = true;
            }
            else if (!string.IsNullOrWhiteSpace(acc.AvatarUrl)
                && Uri.TryCreate(acc.AvatarUrl, UriKind.Absolute, out var remoteUri)
                && (remoteUri.Scheme == Uri.UriSchemeHttps || remoteUri.Scheme == Uri.UriSchemeHttp))
            {
                imgUri = remoteUri;
            }

            if (imgUri is not null)
            {
                var bmp = new BitmapImage(imgUri);
                if (isLocalCache)
                {
                    bmp.DecodePixelWidth = 48;
                    bmp.DecodePixelHeight = 48;
                }
                avatarContent.Children.Add(new Border
                {
                    Width = 18,
                    Height = 18,
                    CornerRadius = new CornerRadius(9),
                    HorizontalAlignment = HorizontalAlignment.Center,
                    VerticalAlignment = VerticalAlignment.Center,
                    Child = new Image
                    {
                        Source = bmp,
                        Stretch = Stretch.UniformToFill,
                    },
                });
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
                Margin = new Thickness(0, 1, 1, 0),
                Visibility = hasUnread ? Visibility.Visible : Visibility.Collapsed,
            };
            Canvas.SetZIndex(dot, 10);
            avatarContent.Children.Add(dot);

            var btn = new Button
            {
                Content = avatarContent,
                Width = 26,
                Height = 26,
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
                var currentlyActive = id == state.ActiveAccountId;
                accentRing.Opacity = currentlyActive ? 1.0 : 0.75;
                Canvas.SetZIndex(btn, 50);
            };
            btn.PointerExited += (_, _) =>
            {
                var currentlyActive = id == state.ActiveAccountId;
                accentRing.Opacity = currentlyActive ? 1.0 : 0.0;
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
