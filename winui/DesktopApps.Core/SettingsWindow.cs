using System;
using System.Collections.Generic;
using Microsoft.UI;
using Microsoft.UI.Text;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Windows.System;
using Windows.UI;
using WinRT.Interop;

namespace DesktopApps.Core;

public sealed class SettingsWindow : Window
{
    public static bool? DeterministicAutostartOverride { get; set; }
    public static bool? DeterministicIsDefaultAppOverride { get; set; }

    private readonly DesktopAppConfig _config;
    private readonly AccountsState _state;
    private readonly Action _onStateChanged;
    private readonly Action<string> _onSwitchAccount;
    private readonly Action _onAddAccount;
    private readonly Action<string>? _onRemoveAccount;
    private readonly Action _onOpenWelcome;
    private readonly Func<(bool PrimaryOk, string? PrimaryErr, bool TasksOk, string? TasksErr)>? _onApplyHotkeys;
    private readonly Action? _onFocusParentApp;
    private readonly Action<string?>? _onPreviewErrorPage;
    private readonly Action? _onClearErrorPage;

    private readonly bool _isDark;
    private readonly Color _bgSidebar;
    private readonly Color _bgMain;
    private readonly Color _fgPrimary;
    private readonly Color _fgSecondary;
    private readonly SettingsPageChrome _chrome;

    private readonly Dictionary<string, Button> _navButtons = new();
    private readonly Dictionary<string, Border> _navPills = new();
    private readonly Dictionary<string, TextBlock> _navLabels = new();
    private readonly TextBlock _pageTitleText = new() { FontSize = 26, FontWeight = FontWeights.SemiBold };
    private readonly ScrollViewer _contentScroll = new()
    {
        Padding = new Thickness(24, 2, 24, 22),
        HorizontalScrollMode = ScrollMode.Disabled,
        HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled,
        VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
    };

    private string _currentTab = "general";
    private Action? _refreshDefaultAppStatus;

    public SettingsWindow(
        DesktopAppConfig config,
        AccountsState state,
        int initialTabIndex,
        Action onStateChanged,
        Action<string> onSwitchAccount,
        Action onAddAccount,
        Action onOpenWelcome,
        Func<(bool PrimaryOk, string? PrimaryErr, bool TasksOk, string? TasksErr)>? onApplyHotkeys = null,
        Action? onFocusParentApp = null,
        Action<string?>? onPreviewErrorPage = null,
        Action? onClearErrorPage = null,
        Action<string>? onRemoveAccount = null,
        IntPtr ownerHwnd = default)
    {
        _config = config;
        _state = state;
        _onStateChanged = onStateChanged;
        _onSwitchAccount = onSwitchAccount;
        _onAddAccount = onAddAccount;
        _onRemoveAccount = onRemoveAccount;
        _onOpenWelcome = onOpenWelcome;
        _onApplyHotkeys = onApplyHotkeys;
        _onFocusParentApp = onFocusParentApp;
        _onPreviewErrorPage = onPreviewErrorPage;
        _onClearErrorPage = onClearErrorPage;

        _isDark = Application.Current.RequestedTheme == ApplicationTheme.Dark;
        _bgSidebar = _isDark ? Color.FromArgb(255, 0x20, 0x20, 0x20) : Color.FromArgb(255, 0xF3, 0xF3, 0xF3);
        _bgMain = _isDark ? Color.FromArgb(255, 0x27, 0x27, 0x27) : Color.FromArgb(255, 0xF9, 0xF9, 0xF9);
        _fgPrimary = _isDark ? Color.FromArgb(255, 0xF3, 0xF3, 0xF3) : Color.FromArgb(255, 0x1A, 0x1A, 0x1A);
        _fgSecondary = _isDark ? Color.FromArgb(255, 0xC2, 0xC2, 0xC2) : Color.FromArgb(255, 0x5D, 0x5D, 0x5D);
        _chrome = new SettingsPageChrome(_isDark);

        Title = $"{config.Title} — Settings";
        ExtendsContentIntoTitleBar = true;

        var hwnd = WindowNative.GetWindowHandle(this);
        var appWindow = AppWindow.GetFromWindowId(Win32Interop.GetWindowIdFromWindow(hwnd));
        appWindow.SetIcon(BrandAssets.EnsureAppIcoPath(config));
        appWindow.Resize(Win32InteropHelper.ScaleDipSize(hwnd, 740, 620));
        Win32InteropHelper.CenterOverOwner(appWindow, ownerHwnd);
        if (appWindow.Presenter is OverlappedPresenter presenter)
        {
            presenter.IsResizable = false;
            presenter.IsMaximizable = false;
            presenter.IsMinimizable = false;
        }
        appWindow.TitleBar.PreferredHeightOption = TitleBarHeightOption.Standard;
        appWindow.TitleBar.ButtonBackgroundColor = Colors.Transparent;
        appWindow.TitleBar.ButtonInactiveBackgroundColor = Colors.Transparent;
        appWindow.TitleBar.ButtonForegroundColor = _fgPrimary;
        appWindow.TitleBar.ButtonInactiveForegroundColor = _fgSecondary;

        BuildShell(initialTabIndex);
        Activated += (_, args) =>
        {
            if (args.WindowActivationState != WindowActivationState.Deactivated && _currentTab == "general")
            {
                _refreshDefaultAppStatus?.Invoke();
            }
        };
    }

    private void BuildShell(int initialTabIndex)
    {
        var root = new Grid
        {
            Background = new SolidColorBrush(_bgSidebar),
        };
        root.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(216) });
        root.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

        var sidebar = new StackPanel
        {
            Padding = new Thickness(8, 12, 8, 14),
            Spacing = 2,
            Background = new SolidColorBrush(_bgSidebar),
        };

        var brandRow = new StackPanel
        {
            Orientation = Orientation.Horizontal,
            Spacing = 10,
            Padding = new Thickness(10, 6, 10, 16),
        };
        brandRow.Children.Add(BrandAssets.CreateBrandLogoImage(_config, 24));
        var brandText = new StackPanel();
        brandText.Children.Add(new TextBlock
        {
            Text = _config.Title,
            FontSize = 13,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(_fgPrimary),
        });
        brandText.Children.Add(new TextBlock
        {
            Text = "Settings",
            FontSize = 11,
            Foreground = new SolidColorBrush(_fgSecondary),
        });
        brandRow.Children.Add(brandText);
        sidebar.Children.Add(brandRow);

        (string Id, string Label, string Icon)[] tabs =
        [
            ("general", "General", "gear"),
            ("accounts", "Accounts", "users"),
            ("privacy", "Privacy & permissions", "shield"),
            ("about", "About", "info"),
        ];

        foreach (var tab in tabs)
        {
            sidebar.Children.Add(CreateNavItem(tab.Id, tab.Label, tab.Icon));
        }

        Grid.SetColumn(sidebar, 0);
        root.Children.Add(sidebar);

        var mainBorder = new Border
        {
            Background = new SolidColorBrush(_bgMain),
            BorderBrush = new SolidColorBrush(_chrome.BorderSubtle),
            BorderThickness = new Thickness(1, 1, 0, 0),
            CornerRadius = new CornerRadius(8, 0, 0, 0),
        };

        var mainGrid = new Grid();
        mainGrid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(54) });
        mainGrid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

        var topBar = new Grid
        {
            Background = new SolidColorBrush(Colors.Transparent),
            Padding = new Thickness(24, 16, 48, 0),
        };
        _pageTitleText.Foreground = new SolidColorBrush(_fgPrimary);
        topBar.Children.Add(_pageTitleText);
        Grid.SetRow(topBar, 0);
        mainGrid.Children.Add(topBar);

        Grid.SetRow(_contentScroll, 1);
        mainGrid.Children.Add(_contentScroll);

        mainBorder.Child = mainGrid;
        Grid.SetColumn(mainBorder, 1);
        root.Children.Add(mainBorder);

        root.KeyDown += (_, e) =>
        {
            if (e.Key == VirtualKey.Escape)
            {
                Close();
            }
        };

        Content = root;
        SetTitleBar(topBar);

        var startId = Math.Clamp(initialTabIndex, 0, 3) switch
        {
            1 => "accounts",
            2 => "privacy",
            3 => "about",
            _ => "general",
        };
        SelectTab(startId);
    }

    private UIElement CreateNavItem(string id, string label, string iconName)
    {
        var itemGrid = new Grid { ColumnSpacing = 10, HorizontalAlignment = HorizontalAlignment.Stretch };
        itemGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        itemGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        itemGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

        var pill = new Border
        {
            Width = 3,
            Height = 16,
            CornerRadius = new CornerRadius(2),
            Background = new SolidColorBrush(FluentStyles.Win11Blue),
            Visibility = Visibility.Collapsed,
            VerticalAlignment = VerticalAlignment.Center,
            Margin = new Thickness(-8, 0, 0, 0),
        };
        Grid.SetColumn(pill, 0);
        itemGrid.Children.Add(pill);

        var icon = BrandAssets.CreateSvgIcon(iconName, _chrome.FgIcon, 16);
        icon.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(icon, 1);
        itemGrid.Children.Add(icon);

        var text = new TextBlock
        {
            Text = label,
            FontSize = 13.5,
            Foreground = new SolidColorBrush(_fgPrimary),
            VerticalAlignment = VerticalAlignment.Center,
        };
        Grid.SetColumn(text, 2);
        itemGrid.Children.Add(text);

        var btn = new Button
        {
            Content = itemGrid,
            HorizontalAlignment = HorizontalAlignment.Stretch,
            HorizontalContentAlignment = HorizontalAlignment.Stretch,
            Padding = new Thickness(12, 8, 12, 8),
            CornerRadius = new CornerRadius(5),
            BorderThickness = new Thickness(0),
        };
        btn.Click += (_, _) => SelectTab(id);

        _navButtons[id] = btn;
        _navPills[id] = pill;
        _navLabels[id] = text;
        SyncNavButtonState(id, isActive: false);
        return btn;
    }

    private void SyncNavButtonState(string id, bool isActive)
    {
        var btn = _navButtons[id];
        var baseTint = _isDark ? (byte)255 : (byte)0;
        FluentStyles.ApplyButtonStateBrushes(
            btn,
            bgNormal: isActive ? Color.FromArgb(16, baseTint, baseTint, baseTint) : Colors.Transparent,
            bgHover: Color.FromArgb(isActive ? (byte)22 : (byte)14, baseTint, baseTint, baseTint),
            bgPressed: Color.FromArgb(28, baseTint, baseTint, baseTint),
            fgNormal: _fgPrimary,
            fgHover: _fgPrimary,
            borderNormal: Colors.Transparent,
            borderHover: Colors.Transparent);
        _navPills[id].Visibility = isActive ? Visibility.Visible : Visibility.Collapsed;
        _navLabels[id].FontWeight = isActive ? FontWeights.SemiBold : FontWeights.Normal;
    }

    public void SelectTab(string id)
    {
        _currentTab = id;
        foreach (var key in _navButtons.Keys)
        {
            SyncNavButtonState(key, isActive: key == id);
        }

        _pageTitleText.Text = id switch
        {
            "accounts" => "Accounts",
            "privacy" => "Privacy & permissions",
            "about" => "About",
            _ => "General",
        };

        _contentScroll.ChangeView(0, 0, null, true);
        _refreshDefaultAppStatus = null;
        var nextPage = id switch
        {
            "accounts" => SettingsAccountsPage.Build(
                _chrome, _config, _state, _onStateChanged, _onSwitchAccount, _onAddAccount, _onRemoveAccount),
            "privacy" => SettingsPrivacyPage.Build(_chrome, _config, _state, _onStateChanged),
            "about" => SettingsAboutPage.Build(
                _chrome, _config, _onOpenWelcome, _onPreviewErrorPage, _onClearErrorPage),
            _ => SettingsGeneralPage.Build(
                _chrome, _config, _state, _onStateChanged, _onApplyHotkeys, _onFocusParentApp,
                refresh => _refreshDefaultAppStatus = refresh),
        };
        _contentScroll.Content = nextPage;
        FluentStyles.PlayEntranceTransition(nextPage, 6);
    }
}
