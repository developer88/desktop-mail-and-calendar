using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.UI;
using Microsoft.UI.Text;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.System;
using Windows.UI;
using WinRT.Interop;

namespace DesktopApps.Core;

public sealed class SettingsWindow : Window
{
    public static bool? DeterministicAutostartOverride { get; set; }

    private readonly DesktopAppConfig _config;
    private readonly AccountsState _state;
    private readonly Action _onStateChanged;
    private readonly Action<string> _onSwitchAccount;
    private readonly Action _onAddAccount;
    private readonly Action _onOpenWelcome;
    private readonly Func<(bool PrimaryOk, string? PrimaryErr, bool TasksOk, string? TasksErr)>? _onApplyHotkeys;
    private readonly Action? _onFocusParentApp;
    private readonly Action<string?>? _onPreviewErrorPage;
    private readonly Action? _onClearErrorPage;

    private readonly bool _isDark;
    private readonly Color _bgSidebar;
    private readonly Color _bgMain;
    private readonly Color _bgCard;
    private readonly Color _borderSubtle;
    private readonly Color _borderHover;
    private readonly Color _fgPrimary;
    private readonly Color _fgSecondary;
    private readonly Color _fgIcon;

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
        Action? onClearErrorPage = null)
    {
        _config = config;
        _state = state;
        _onStateChanged = onStateChanged;
        _onSwitchAccount = onSwitchAccount;
        _onAddAccount = onAddAccount;
        _onOpenWelcome = onOpenWelcome;
        _onApplyHotkeys = onApplyHotkeys;
        _onFocusParentApp = onFocusParentApp;
        _onPreviewErrorPage = onPreviewErrorPage;
        _onClearErrorPage = onClearErrorPage;
        _onApplyHotkeys = onApplyHotkeys;
        _onFocusParentApp = onFocusParentApp;

        _isDark = Application.Current.RequestedTheme == ApplicationTheme.Dark;
        _bgSidebar = _isDark ? Color.FromArgb(255, 0x20, 0x20, 0x20) : Color.FromArgb(255, 0xF3, 0xF3, 0xF3);
        _bgMain = _isDark ? Color.FromArgb(255, 0x27, 0x27, 0x27) : Color.FromArgb(255, 0xF9, 0xF9, 0xF9);
        _bgCard = _isDark ? Color.FromArgb(255, 0x2B, 0x2B, 0x2B) : Colors.White;
        _borderSubtle = _isDark ? Color.FromArgb(18, 255, 255, 255) : Color.FromArgb(20, 0, 0, 0);
        _borderHover = _isDark ? Color.FromArgb(42, 255, 255, 255) : Color.FromArgb(45, 0, 0, 0);
        _fgPrimary = _isDark ? Color.FromArgb(255, 0xF3, 0xF3, 0xF3) : Color.FromArgb(255, 0x1A, 0x1A, 0x1A);
        _fgSecondary = _isDark ? Color.FromArgb(255, 0xC2, 0xC2, 0xC2) : Color.FromArgb(255, 0x5D, 0x5D, 0x5D);
        _fgIcon = _isDark ? Color.FromArgb(255, 0xC4, 0xC7, 0xC5) : Color.FromArgb(255, 0x44, 0x47, 0x46);

        Title = $"{config.Title} — Settings";
        ExtendsContentIntoTitleBar = true;

        var hwnd = WindowNative.GetWindowHandle(this);
        var appWindow = AppWindow.GetFromWindowId(Win32Interop.GetWindowIdFromWindow(hwnd));
        appWindow.SetIcon(BrandAssets.EnsureAppIcoPath(config));
        appWindow.Resize(Win32InteropHelper.ScaleDipSize(hwnd, 740, 620));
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
            BorderBrush = new SolidColorBrush(_borderSubtle),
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

        var icon = BrandAssets.CreateSvgIcon(iconName, _fgIcon, 16);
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
        var nextPage = id switch
        {
            "accounts" => BuildAccountsPage(),
            "privacy" => BuildPrivacyPage(),
            "about" => BuildAboutPage(),
            _ => BuildGeneralPage(),
        };
        _contentScroll.Content = nextPage;
        FluentStyles.PlayEntranceTransition(nextPage, 6);
    }

    private StackPanel BuildGeneralPage()
    {
        var isCalendar = _config.Kind == AppKind.Calendar;
        var page = CreatePageStack("Application preferences and system integration.");

        page.Children.Add(CreateGroupLabel(isCalendar ? "Notifications" : "Notifications & Taskbar"));

        var testBtn = FluentStyles.CreateStandardButton("Send test notification", _isDark, _fgPrimary, minWidth: 154);
        testBtn.Click += async (_, _) =>
        {
            var ok = ToastBridge.ShowNotification(
                _config,
                _config.Title,
                isCalendar
                    ? "Notifications are working! You will receive alerts for upcoming events."
                    : "Notifications are working! You will receive alerts when new messages arrive.",
                _state.ActiveAccount.DisplayLabel,
                _onFocusParentApp);

            testBtn.Content = ok ? "Notification sent" : "Notifications disabled in Windows";
            await Task.Delay(3000);
            testBtn.Content = "Send test notification";
        };

        var notifSwitch = FluentStyles.CreateToggleSwitch(_state.NotificationsEnabled, _isDark, enabled =>
        {
            _state.NotificationsEnabled = enabled;
            AccountsStore.Save(_config, _state);
            _onStateChanged();
        });

        var notifRight = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 12, VerticalAlignment = VerticalAlignment.Center };
        notifRight.Children.Add(testBtn);
        notifRight.Children.Add(notifSwitch);
        page.Children.Add(CreateCard("bell", "Desktop Notifications",
            isCalendar
                ? "Allow notifications for upcoming calendar events and reminders."
                : "Allow notifications for incoming emails.",
            notifRight));

        if (!isCalendar)
        {
            var badgeSwitch = FluentStyles.CreateToggleSwitch(_state.ShowUnreadBadge, _isDark, enabled =>
            {
                _state.ShowUnreadBadge = enabled;
                AccountsStore.Save(_config, _state);
                _onStateChanged();
            });
            page.Children.Add(CreateCard("badge", "Taskbar Unread Badge",
                "Show unread email count pill on the taskbar icon.",
                badgeSwitch));
        }

        page.Children.Add(CreateGroupLabel("Keyboard Shortcuts"));
        page.Children.Add(BuildHotkeyCard(
            title: isCalendar ? "Calendar View Shortcut" : "Global Keyboard Shortcut",
            description: isCalendar
                ? "Bring Desktop Calendar to the foreground and switch to Calendar view."
                : "Focus Desktop Mail and open compose from anywhere.",
            defaultShortcut: HotkeyParser.DefaultForApp(_config.Kind),
            getCurrentShortcut: () => _state.EffectivePrimaryHotkey(_config.Kind),
            setShortcut: s => _state.GlobalHotkeyShortcut = s,
            getEnabled: () => _state.GlobalHotkeyEnabled,
            setEnabled: e => _state.GlobalHotkeyEnabled = e,
            isTasksHotkey: false));

        if (isCalendar)
        {
            page.Children.Add(BuildHotkeyCard(
                title: "Tasks View Shortcut",
                description: "Bring Desktop Calendar to the foreground and switch to Tasks view.",
                defaultShortcut: HotkeyParser.DefaultCalendarTasksHotkey,
                getCurrentShortcut: () => _state.EffectiveTasksHotkey(),
                setShortcut: s => _state.TasksHotkeyShortcut = s,
                getEnabled: () => _state.TasksHotkeyEnabled,
                setEnabled: e => _state.TasksHotkeyEnabled = e,
                isTasksHotkey: true));
        }

        page.Children.Add(CreateGroupLabel("System Integration"));
        var autostartOn = DeterministicAutostartOverride
            ?? (OperatingSystem.IsWindows() && AutostartAndAssociationHelper.IsAutostartEnabled(_config));
        var autostartSwitch = FluentStyles.CreateToggleSwitch(autostartOn, _isDark, enabled =>
        {
            if (OperatingSystem.IsWindows())
            {
                AutostartAndAssociationHelper.SetAutostartEnabled(_config, enabled);
            }
        });
        page.Children.Add(CreateCard("login", "Open at login",
            $"Start {_config.Title} automatically when you sign into Windows.",
            autostartSwitch));

        var openWinSettingsBtn = FluentStyles.CreateStandardButton("Open Windows Settings", _isDark, _fgPrimary);
        openWinSettingsBtn.Click += (_, _) => AutostartAndAssociationHelper.OpenWindowsDefaultAppsSettings();
        page.Children.Add(CreateCard("link",
            isCalendar ? "Default Calendar App" : "Default Email App",
            isCalendar
                ? "To set as default for calendar links (.ics & webcal://), select Desktop Calendar under Default apps in Windows Settings."
                : "To set as default for mailto: links, select Desktop Mail under Default apps in Windows Settings.",
            openWinSettingsBtn));

        var regAssocBtn = FluentStyles.CreateStandardButton("Register Associations", _isDark, _fgPrimary);
        regAssocBtn.Click += async (_, _) =>
        {
            regAssocBtn.IsEnabled = false;
            regAssocBtn.Content = "Registering...";
            var ok = OperatingSystem.IsWindows() && AumidAndProtocolRegistrar.RegisterProtocolAssociations(_config);
            regAssocBtn.Content = ok ? "Registered ✓" : "Registration Failed";
            await Task.Delay(2500);
            regAssocBtn.IsEnabled = true;
            regAssocBtn.Content = "Register Associations";
        };
        page.Children.Add(CreateCard("link",
            isCalendar ? "Protocol & File Associations" : "Protocol Associations",
            isCalendar
                ? "Ensure webcal://, webcals:// protocols and .ics file associations are registered with Windows."
                : "Ensure mailto: protocol association is registered with Windows.",
            regAssocBtn));

        return page;
    }

    private Border BuildHotkeyCard(
        string title,
        string description,
        string defaultShortcut,
        Func<string> getCurrentShortcut,
        Action<string?> setShortcut,
        Func<bool> getEnabled,
        Action<bool> setEnabled,
        bool isTasksHotkey)
    {
        var errorText = new TextBlock
        {
            FontSize = 11.5,
            Foreground = new SolidColorBrush(FluentStyles.DangerRed),
            Visibility = Visibility.Collapsed,
            Margin = new Thickness(0, 3, 0, 0),
        };

        var shortcutBtn = FluentStyles.CreateStandardButton(getCurrentShortcut(), _isDark, _fgPrimary, minWidth: 132);
        shortcutBtn.FontFamily = new FontFamily("Cascadia Mono, Consolas, Segoe UI");
        shortcutBtn.FontSize = 12;
        shortcutBtn.FontWeight = FontWeights.SemiBold;
        shortcutBtn.CornerRadius = new CornerRadius(6);
        shortcutBtn.UseSystemFocusVisuals = false;
        ToolTipService.SetToolTip(shortcutBtn, $"Click and press a key combination (e.g. {defaultShortcut})");

        var isRecording = false;
        void StopRecording(bool restoreText = true)
        {
            if (!isRecording) return;
            isRecording = false;
            if (restoreText)
            {
                shortcutBtn.Content = getCurrentShortcut();
            }
            FluentStyles.ApplyButtonStateBrushes(
                shortcutBtn,
                bgNormal: _isDark ? Color.FromArgb(255, 0x32, 0x32, 0x32) : Colors.White,
                bgHover: _isDark ? Color.FromArgb(255, 0x3D, 0x3D, 0x3D) : Color.FromArgb(255, 0xF3, 0xF4, 0xF6),
                bgPressed: _isDark ? Color.FromArgb(255, 0x29, 0x29, 0x29) : Color.FromArgb(255, 0xE5, 0xE7, 0xEB),
                fgNormal: _fgPrimary,
                fgHover: _isDark ? Colors.White : Color.FromArgb(255, 0x0F, 0x17, 0x2A),
                borderNormal: _isDark ? Color.FromArgb(42, 255, 255, 255) : Color.FromArgb(40, 0, 0, 0),
                borderHover: _isDark ? Color.FromArgb(68, 255, 255, 255) : Color.FromArgb(65, 0, 0, 0));
        }

        shortcutBtn.Click += (_, _) =>
        {
            isRecording = true;
            shortcutBtn.Content = "Press keys...";
            var focusBorder = FluentStyles.Win11Blue;
            FluentStyles.ApplyButtonStateBrushes(
                shortcutBtn,
                bgNormal: _isDark ? Color.FromArgb(255, 0x1E, 0x29, 0x3B) : Color.FromArgb(255, 0xF0, 0xF7, 0xFF),
                bgHover: _isDark ? Color.FromArgb(255, 0x1E, 0x29, 0x3B) : Color.FromArgb(255, 0xF0, 0xF7, 0xFF),
                bgPressed: _isDark ? Color.FromArgb(255, 0x1E, 0x29, 0x3B) : Color.FromArgb(255, 0xE0, 0xEF, 0xFF),
                fgNormal: FluentStyles.Win11Blue,
                fgHover: FluentStyles.Win11Blue,
                borderNormal: focusBorder,
                borderHover: focusBorder);
        };
        shortcutBtn.LostFocus += (_, _) => StopRecording(restoreText: true);

        var resetBtn = FluentStyles.CreateStandardButton("Reset", _isDark, _fgPrimary);
        resetBtn.Visibility = string.Equals(getCurrentShortcut().Trim(), defaultShortcut, StringComparison.OrdinalIgnoreCase)
            ? Visibility.Collapsed
            : Visibility.Visible;

        void CommitShortcut(string candidate)
        {
            if (!HotkeyParser.TryParse(candidate, out var parsed, out var parseErr) || parsed is null)
            {
                errorText.Text = parseErr;
                errorText.Visibility = Visibility.Visible;
                StopRecording(restoreText: true);
                return;
            }

            setShortcut(parsed.Canonical);
            AccountsStore.Save(_config, _state);
            isRecording = false;
            shortcutBtn.Content = parsed.Canonical;
            StopRecording(restoreText: false);
            resetBtn.Visibility = string.Equals(parsed.Canonical, defaultShortcut, StringComparison.OrdinalIgnoreCase)
                ? Visibility.Collapsed
                : Visibility.Visible;

            if (_onApplyHotkeys is not null)
            {
                var res = _onApplyHotkeys();
                var err = isTasksHotkey ? res.TasksErr : res.PrimaryErr;
                if (!string.IsNullOrEmpty(err))
                {
                    errorText.Text = err;
                    errorText.Visibility = Visibility.Visible;
                    return;
                }
            }

            errorText.Visibility = Visibility.Collapsed;
        }

        shortcutBtn.PreviewKeyDown += (_, e) =>
        {
            if (!isRecording) return;
            if (e.Key == VirtualKey.Escape)
            {
                StopRecording(restoreText: true);
                e.Handled = true;
                return;
            }

            var captured = TryCaptureKeyCombo(e.Key);
            if (!string.IsNullOrEmpty(captured))
            {
                e.Handled = true;
                CommitShortcut(captured);
            }
        };

        resetBtn.Click += (_, _) => CommitShortcut(defaultShortcut);

        var toggle = FluentStyles.CreateToggleSwitch(getEnabled(), _isDark, enabled =>
        {
            setEnabled(enabled);
            AccountsStore.Save(_config, _state);
            _onApplyHotkeys?.Invoke();
        });

        var right = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8, VerticalAlignment = VerticalAlignment.Center };
        right.Children.Add(shortcutBtn);
        right.Children.Add(resetBtn);
        right.Children.Add(toggle);

        return CreateCard("keyboard", title, description, right, extraBottomElement: errorText);
    }

    private static string? TryCaptureKeyCombo(VirtualKey key)
    {
        if (key is VirtualKey.Control or VirtualKey.LeftControl or VirtualKey.RightControl
            or VirtualKey.Menu or VirtualKey.LeftMenu or VirtualKey.RightMenu
            or VirtualKey.Shift or VirtualKey.LeftShift or VirtualKey.RightShift
            or VirtualKey.LeftWindows or VirtualKey.RightWindows or VirtualKey.Tab)
        {
            return null;
        }

        var mods = new List<string>(4);
        if (IsKeyDown(VirtualKey.LeftWindows) || IsKeyDown(VirtualKey.RightWindows)) mods.Add("Win");
        if (IsKeyDown(VirtualKey.Control)) mods.Add("Ctrl");
        if (IsKeyDown(VirtualKey.Menu)) mods.Add("Alt");
        if (IsKeyDown(VirtualKey.Shift)) mods.Add("Shift");
        if (mods.Count == 0) return null;

        string? keyName = null;
        if (key is >= VirtualKey.A and <= VirtualKey.Z)
            keyName = ((char)('A' + (key - VirtualKey.A))).ToString();
        else if (key is >= VirtualKey.Number0 and <= VirtualKey.Number9)
            keyName = ((char)('0' + (key - VirtualKey.Number0))).ToString();
        else if (key is >= VirtualKey.F1 and <= VirtualKey.F24)
            keyName = $"F{(int)(key - VirtualKey.F1 + 1)}";
        else if (key == VirtualKey.Space)
            keyName = "Space";

        if (string.IsNullOrEmpty(keyName)) return null;
        mods.Add(keyName);
        return string.Join("+", mods);
    }

    private static bool IsKeyDown(VirtualKey vk) =>
        (Microsoft.UI.Input.InputKeyboardSource.GetKeyStateForCurrentThread(vk) & Windows.UI.Core.CoreVirtualKeyStates.Down) != 0;

    private StackPanel BuildAccountsPage()
    {
        var page = CreatePageStack("Manage connected Google accounts, notifications, and unread badges.");

        var headerRow = new Grid { Margin = new Thickness(0, 0, 0, 8), ColumnSpacing = 12 };
        headerRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        headerRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var headerText = new StackPanel { Spacing = 2 };
        headerText.Children.Add(new TextBlock
        {
            Text = "Google Accounts",
            FontSize = 14,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(_fgPrimary),
        });
        headerText.Children.Add(new TextBlock
        {
            Text = "All accounts stay active in the background for notifications and unread counts.",
            FontSize = 12,
            Foreground = new SolidColorBrush(_fgSecondary),
            TextWrapping = TextWrapping.Wrap,
        });
        Grid.SetColumn(headerText, 0);
        headerRow.Children.Add(headerText);

        var addBtnContent = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 6 };
        addBtnContent.Children.Add(BrandAssets.CreateSvgIcon("plus", Colors.White, 13));
        addBtnContent.Children.Add(new TextBlock { Text = "Add account", FontSize = 13, FontWeight = FontWeights.Medium, Foreground = new SolidColorBrush(Colors.White) });

        var addBtn = FluentStyles.CreateAccentButton(
            addBtnContent,
            FluentStyles.Win11Blue,
            FluentStyles.Win11BlueHover,
            FluentStyles.Win11BluePressed,
            height: 32,
            cornerRadius: 5);
        addBtn.VerticalAlignment = VerticalAlignment.Center;
        var accountsListPanel = new StackPanel { Spacing = 0 };
        void PopulateAccountsList()
        {
            accountsListPanel.Children.Clear();
            Color[] avatarPalette =
            [
                Color.FromArgb(255, 0x25, 0x63, 0xEB),
                Color.FromArgb(255, 0x0D, 0x94, 0x88),
                Color.FromArgb(255, 0xEA, 0x58, 0x0C),
                Color.FromArgb(255, 0x7C, 0x3A, 0xED),
            ];

            for (var i = 0; i < _state.Accounts.Count; i++)
            {
                var acc = _state.Accounts[i];
                var isActive = acc.Id == _state.ActiveAccountId;
                var label = acc.GetDisplayLabel(i);
                var initials = acc.GetInitials(i);

                var rowGrid = new Grid { ColumnSpacing = 12 };
                rowGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                rowGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
                rowGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

                var avatar = new Border
                {
                    Width = 34,
                    Height = 34,
                    CornerRadius = new CornerRadius(17),
                    Background = new SolidColorBrush(avatarPalette[i % avatarPalette.Length]),
                    VerticalAlignment = VerticalAlignment.Center,
                    Child = new TextBlock
                    {
                        Text = initials,
                        FontSize = 12,
                        FontWeight = FontWeights.SemiBold,
                        Foreground = new SolidColorBrush(Colors.White),
                        HorizontalAlignment = HorizontalAlignment.Center,
                        VerticalAlignment = VerticalAlignment.Center,
                    },
                };
                Grid.SetColumn(avatar, 0);
                rowGrid.Children.Add(avatar);

                var meta = new StackPanel { Spacing = 2, VerticalAlignment = VerticalAlignment.Center };
                var nameRow = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
                nameRow.Children.Add(new TextBlock
                {
                    Text = label,
                    FontSize = 13.5,
                    FontWeight = FontWeights.SemiBold,
                    Foreground = new SolidColorBrush(_fgPrimary),
                    VerticalAlignment = VerticalAlignment.Center,
                });
                if (isActive)
                {
                    var activeRow = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 5, VerticalAlignment = VerticalAlignment.Center };
                    activeRow.Children.Add(new Microsoft.UI.Xaml.Shapes.Ellipse
                    {
                        Width = 6,
                        Height = 6,
                        Fill = new SolidColorBrush(FluentStyles.Win11Blue),
                        VerticalAlignment = VerticalAlignment.Center,
                    });
                    activeRow.Children.Add(new TextBlock
                    {
                        Text = "Active",
                        FontSize = 11,
                        FontWeight = FontWeights.SemiBold,
                        Foreground = new SolidColorBrush(FluentStyles.Win11Blue),
                        VerticalAlignment = VerticalAlignment.Center,
                    });
                    nameRow.Children.Add(new Border
                    {
                        CornerRadius = new CornerRadius(10),
                        Padding = new Thickness(8, 2, 8, 2),
                        Background = new SolidColorBrush(Color.FromArgb(16, 0x00, 0x78, 0xD4)),
                        BorderBrush = new SolidColorBrush(Color.FromArgb(44, 0x00, 0x78, 0xD4)),
                        BorderThickness = new Thickness(1),
                        Child = activeRow,
                    });
                }
                meta.Children.Add(nameRow);
                meta.Children.Add(new TextBlock
                {
                    Text = acc.Email ?? "Sign in to sync this account",
                    FontSize = 12,
                    Foreground = new SolidColorBrush(_fgSecondary),
                });
                Grid.SetColumn(meta, 1);
                rowGrid.Children.Add(meta);

                var actions = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8, VerticalAlignment = VerticalAlignment.Center };
                if (!isActive)
                {
                    var switchBtn = FluentStyles.CreateStandardButton("Switch", _isDark, _fgPrimary);
                    var id = acc.Id;
                    switchBtn.Click += (_, _) =>
                    {
                        _onSwitchAccount(id);
                        PopulateAccountsList();
                    };
                    actions.Children.Add(switchBtn);
                }
                if (_state.Accounts.Count > 1)
                {
                    var removeBtn = FluentStyles.CreateDangerOutlineButton("Remove", _isDark);
                    var id = acc.Id;
                    removeBtn.Click += (_, _) =>
                    {
                        if (_state.RemoveAccount(id))
                        {
                            AccountsStore.Save(_config, _state);
                            _onStateChanged();
                            PopulateAccountsList();
                        }
                    };
                    actions.Children.Add(removeBtn);
                }
                Grid.SetColumn(actions, 2);
                rowGrid.Children.Add(actions);

                var cardBrush = new SolidColorBrush(isActive ? FluentStyles.Win11Blue : _borderSubtle);
                var card = new Border
                {
                    CornerRadius = new CornerRadius(6),
                    Padding = new Thickness(16, 12, 16, 12),
                    Margin = new Thickness(0, 0, 0, 4),
                    Background = new SolidColorBrush(_bgCard),
                    BorderBrush = cardBrush,
                    BorderThickness = isActive ? new Thickness(3, 1, 1, 1) : new Thickness(1),
                    Child = rowGrid,
                };
                if (!isActive)
                {
                    card.PointerEntered += (_, _) => cardBrush.Color = _borderHover;
                    card.PointerExited += (_, _) => cardBrush.Color = _borderSubtle;
                }
                accountsListPanel.Children.Add(card);
            }
        }

        addBtn.Click += (_, _) =>
        {
            _onAddAccount();
            PopulateAccountsList();
        };
        Grid.SetColumn(addBtn, 1);
        headerRow.Children.Add(addBtn);
        page.Children.Add(headerRow);

        PopulateAccountsList();
        page.Children.Add(accountsListPanel);

        return page;
    }

    private StackPanel BuildPrivacyPage()
    {
        var isCalendar = _config.Kind == AppKind.Calendar;
        var page = CreatePageStack(isCalendar
            ? "Control what device hardware and capabilities Calendar can access."
            : "Control what device hardware and capabilities Mail can access.");

        var micToggle = FluentStyles.CreateToggleSwitch(_state.PermMic, _isDark, v =>
        {
            _state.PermMic = v;
            AccountsStore.Save(_config, _state);
        });
        page.Children.Add(CreateCard("mic", "Microphone",
            isCalendar
                ? "Allow voice calls and meetings inside Calendar to access your microphone."
                : "Allow Desktop Mail to access your microphone for audio and voice calls.",
            micToggle));

        var camToggle = FluentStyles.CreateToggleSwitch(_state.PermCamera, _isDark, v =>
        {
            _state.PermCamera = v;
            AccountsStore.Save(_config, _state);
        });
        page.Children.Add(CreateCard("camera", "Camera",
            isCalendar
                ? "Allow video calls and meetings inside Calendar to access your camera."
                : "Allow Desktop Mail to access your camera for video calls.",
            camToggle));

        var locToggle = FluentStyles.CreateToggleSwitch(_state.PermLocation, _isDark, v =>
        {
            _state.PermLocation = v;
            AccountsStore.Save(_config, _state);
        });
        page.Children.Add(CreateCard("location", "Location",
            isCalendar
                ? "Allow Desktop Calendar to access approximate location for event addresses and directions."
                : "Allow Desktop Mail to access approximate location for security alerts and sign-in verification.",
            locToggle));

        var resetBtn = FluentStyles.CreateDangerOutlineButton("Reset stored permissions", _isDark);
        resetBtn.Margin = new Thickness(0, 10, 0, 0);
        resetBtn.HorizontalAlignment = HorizontalAlignment.Left;
        resetBtn.Click += async (_, _) =>
        {
            _state.ResetStoredPermissions();
            AccountsStore.Save(_config, _state);
            micToggle.IsOn = false;
            camToggle.IsOn = false;
            locToggle.IsOn = false;
            _onStateChanged();
            resetBtn.Content = "Permissions reset";
            await Task.Delay(1800);
            resetBtn.Content = "Reset stored permissions";
        };
        page.Children.Add(resetBtn);

        return page;
    }

    private StackPanel BuildAboutPage()
    {
        var isCalendar = _config.Kind == AppKind.Calendar;
        var service = isCalendar ? "Google Calendar" : "Gmail";
        var page = CreatePageStack($"An independent, unofficial wrapper for {service}.");
        var version = DesktopAppConfig.GetVersionString();

        var verLeft = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8, VerticalAlignment = VerticalAlignment.Center };
        verLeft.Children.Add(new TextBlock { Text = "Build Version", FontSize = 14, Foreground = new SolidColorBrush(_fgSecondary) });
        verLeft.Children.Add(new TextBlock { Text = version, FontSize = 14, FontWeight = FontWeights.SemiBold, Foreground = new SolidColorBrush(_fgPrimary) });

        var updateBtn = FluentStyles.CreateStandardButton("Check for Updates", _isDark, _fgPrimary);
        string? stagedInstaller = null;
        string? releaseUrl = null;
        updateBtn.Click += async (_, _) =>
        {
            if (!string.IsNullOrEmpty(stagedInstaller))
            {
                if (UpdateChecker.LaunchStagedUpdateInstaller(stagedInstaller))
                {
                    Application.Current.Exit();
                }
                return;
            }
            if (!string.IsNullOrEmpty(releaseUrl))
            {
                AutostartAndAssociationHelper.OpenExternalUrl(releaseUrl);
                return;
            }

            updateBtn.IsEnabled = false;
            updateBtn.Content = "Checking for updates...";
            var res = await UpdateChecker.CheckForUpdatesAsync(_config, version, stageInstaller: true);
            if (res.UpdateAvailable)
            {
                var accent = isCalendar ? Color.FromArgb(255, 0x16, 0xA3, 0x4A) : Color.FromArgb(255, 0xEA, 0x58, 0x0C);
                var hover = isCalendar ? Color.FromArgb(255, 0x15, 0x80, 0x3D) : Color.FromArgb(255, 0xC2, 0x41, 0x0C);
                var press = isCalendar ? Color.FromArgb(255, 0x14, 0x53, 0x2D) : Color.FromArgb(255, 0x9A, 0x34, 0x12);
                FluentStyles.ApplyButtonStateBrushes(updateBtn, accent, hover, press, Colors.White, Colors.White, accent, hover);
                updateBtn.IsEnabled = true;
                if (!string.IsNullOrEmpty(res.StagedInstallerPath))
                {
                    stagedInstaller = res.StagedInstallerPath;
                    updateBtn.Content = $"Restart to update (v{res.LatestVersion})";
                }
                else
                {
                    releaseUrl = res.ReleaseUrl ?? "https://github.com/developer88/desktop-mail-and-calendar/releases/latest";
                    updateBtn.Content = $"Download v{res.LatestVersion} ↗";
                }
                return;
            }

            updateBtn.Content = $"You are on the latest version (v{version})";
            await Task.Delay(3200);
            updateBtn.IsEnabled = true;
            updateBtn.Content = "Check for Updates";
        };

        var verGrid = new Grid();
        verGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        verGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        Grid.SetColumn(verLeft, 0);
        Grid.SetColumn(updateBtn, 1);
        verGrid.Children.Add(verLeft);
        verGrid.Children.Add(updateBtn);
        page.Children.Add(WrapInCardBorder(verGrid));

        const string kofiCupXaml = """
            <Viewbox xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" Width="20" Height="16">
                <Canvas Width="24" Height="20">
                    <Path Fill="#FFFFFFFF" Data="M 2,4 L 17,4 C 17.55,4 18,4.45 18,5 L 18,12 C 18,15.3 15.3,18 12,18 L 8,18 C 4.7,18 2,15.3 2,12 L 2,5 C 2,4.45 2.45,4 3,4 Z" />
                    <Path Stroke="#FFFFFFFF" StrokeThickness="2.2" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Data="M 17.5,6.5 L 19.5,6.5 C 21.1,6.5 22.3,7.7 22.3,9.3 C 22.3,10.9 21.1,12.1 19.5,12.1 L 17.5,12.1" />
                    <Path Fill="#FFFF5E5B" Data="M 10,14.2 C 10,14.2 6.4,11.8 6.4,9.3 C 6.4,8.0 7.4,7.0 8.6,7.0 C 9.3,7.0 9.8,7.4 10,7.9 C 10.2,7.4 10.7,7.0 11.4,7.0 C 12.6,7.0 13.6,8.0 13.6,9.3 C 13.6,11.8 10,14.2 10,14.2 Z" />
                </Canvas>
            </Viewbox>
            """;
        var kofiContent = new StackPanel
        {
            Orientation = Orientation.Horizontal,
            Spacing = 8,
            VerticalAlignment = VerticalAlignment.Center,
        };
        kofiContent.Children.Add((FrameworkElement)Microsoft.UI.Xaml.Markup.XamlReader.Load(kofiCupXaml));
        kofiContent.Children.Add(new TextBlock
        {
            Text = "Buy me a coffee",
            FontSize = 13.5,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(Colors.White),
            VerticalAlignment = VerticalAlignment.Center,
        });

        var kofiBtn = new Button
        {
            Height = 36,
            MinWidth = 0,
            MinHeight = 0,
            Padding = new Thickness(14, 0, 16, 0),
            BorderThickness = new Thickness(0),
            CornerRadius = new CornerRadius(18),
            VerticalAlignment = VerticalAlignment.Center,
            Content = kofiContent,
        };
        FluentStyles.ApplyButtonStateBrushes(
            kofiBtn,
            bgNormal: Color.FromArgb(255, 0x9A, 0x74, 0xF7),
            bgHover: Color.FromArgb(255, 0x8B, 0x5C, 0xF6),
            bgPressed: Color.FromArgb(255, 0x7C, 0x3A, 0xED),
            fgNormal: Colors.White,
            fgHover: Colors.White,
            borderNormal: Colors.Transparent,
            borderHover: Colors.Transparent);
        kofiBtn.Click += (_, _) => AutostartAndAssociationHelper.OpenExternalUrl("https://ko-fi.com/O5K12AQJGT");
        ToolTipService.SetToolTip(kofiBtn, "Buy Me a Coffee at ko-fi.com");

        var supportText = new StackPanel { Spacing = 3, VerticalAlignment = VerticalAlignment.Center };
        supportText.Children.Add(new TextBlock { Text = "Support Development", FontSize = 14, FontWeight = FontWeights.Medium, Foreground = new SolidColorBrush(_fgPrimary) });
        supportText.Children.Add(new TextBlock { Text = "Free and open source. Contributions help keep updates coming.", FontSize = 12, Foreground = new SolidColorBrush(_fgSecondary), TextWrapping = TextWrapping.Wrap });

        var supportGrid = new Grid { ColumnSpacing = 12 };
        supportGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        supportGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        Grid.SetColumn(supportText, 0);
        Grid.SetColumn(kofiBtn, 1);
        supportGrid.Children.Add(supportText);
        supportGrid.Children.Add(kofiBtn);
        page.Children.Add(WrapInCardBorder(supportGrid));

        var discStack = new StackPanel { Spacing = 8 };
        discStack.Children.Add(new TextBlock
        {
            Text = "Disclaimer & Legal Notice",
            FontSize = 13,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(_fgPrimary),
        });
        discStack.Children.Add(new TextBlock
        {
            Text = $"{_config.Title} is an independent open-source wrapper created solely to provide a focused desktop window for {service}. It has no affiliation, connection, or endorsement with Google LLC or Alphabet Inc. All {service} trademarks, logos, web interfaces, and intellectual property remain the exclusive property of Google LLC.",
            FontSize = 12.5,
            Foreground = new SolidColorBrush(_fgSecondary),
            TextWrapping = TextWrapping.Wrap,
            LineHeight = 18.5,
        });
        discStack.Children.Add(new TextBlock
        {
            Text = "NO WARRANTY: THE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES, MISSED NOTIFICATIONS, OR OTHER LIABILITY ARISING FROM THE USE OF THIS SOFTWARE.",
            FontSize = 11,
            Opacity = 0.85,
            Foreground = new SolidColorBrush(_fgSecondary),
            TextWrapping = TextWrapping.Wrap,
            LineHeight = 16,
        });

        var reviewLink = new HyperlinkButton
        {
            Content = "Review Welcome & Privacy Notice",
            Padding = new Thickness(0, 4, 0, 0),
            FontSize = 12,
            Foreground = new SolidColorBrush(FluentStyles.Win11Blue),
        };
        reviewLink.Click += (_, _) => _onOpenWelcome();
        discStack.Children.Add(reviewLink);

        page.Children.Add(WrapInCardBorder(discStack));

        if (DesktopAppConfig.IsDebugPreviewMode)
        {
            var debugStack = new StackPanel { Spacing = 6 };
            debugStack.Children.Add(new TextBlock
            {
                Text = "Debug Visual Preview",
                FontSize = 13,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(_fgPrimary),
            });
            debugStack.Children.Add(new TextBlock
            {
                Text = "Update badge is pinned in the titlebar. Jump to startup or error pages to inspect visuals:",
                FontSize = 12,
                Foreground = new SolidColorBrush(_fgSecondary),
                TextWrapping = TextWrapping.Wrap,
            });

            var linksGrid = new Grid { ColumnSpacing = 20, RowSpacing = 2 };
            linksGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            linksGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            linksGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            linksGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

            HyperlinkButton MakeDebugLink(string text, Action onClick, int row, int col)
            {
                var link = new HyperlinkButton
                {
                    Content = text,
                    Padding = new Thickness(0, 2, 0, 2),
                    FontSize = 12,
                    Foreground = new SolidColorBrush(FluentStyles.Win11Blue),
                };
                link.Click += (_, _) => onClick();
                Grid.SetRow(link, row);
                Grid.SetColumn(link, col);
                return link;
            }

            linksGrid.Children.Add(MakeDebugLink("Startup / Welcome Page", () => _onOpenWelcome(), 0, 0));
            linksGrid.Children.Add(MakeDebugLink("Offline Error Page", () => _onPreviewErrorPage?.Invoke(null), 0, 1));
            linksGrid.Children.Add(MakeDebugLink("Timeout Error Page", () =>
                _onPreviewErrorPage?.Invoke($"Connection timed out while reaching {service} servers (ERR_TIMED_OUT)."), 1, 0));
            linksGrid.Children.Add(MakeDebugLink("Reset to Live View", () => _onClearErrorPage?.Invoke(), 1, 1));

            debugStack.Children.Add(linksGrid);
            page.Children.Add(WrapInCardBorder(debugStack));
        }

        return page;
    }

    private StackPanel CreatePageStack(string sectionDesc)
    {
        var stack = new StackPanel { Spacing = 4, HorizontalAlignment = HorizontalAlignment.Stretch };
        stack.Children.Add(new TextBlock
        {
            Text = sectionDesc,
            FontSize = 13,
            Foreground = new SolidColorBrush(_fgSecondary),
            Margin = new Thickness(0, 0, 0, 10),
        });
        return stack;
    }

    private TextBlock CreateGroupLabel(string text) => new()
    {
        Text = text,
        FontSize = 12,
        FontWeight = FontWeights.SemiBold,
        Foreground = new SolidColorBrush(_fgSecondary),
        Margin = new Thickness(2, 10, 0, 4),
    };

    private Border CreateCard(
        string iconName,
        string title,
        string description,
        FrameworkElement rightContent,
        FrameworkElement? extraBottomElement = null)
    {
        var grid = new Grid { ColumnSpacing = 14 };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var icon = BrandAssets.CreateSvgIcon(iconName, _fgIcon, 19);
        icon.VerticalAlignment = VerticalAlignment.Top;
        icon.Margin = new Thickness(0, 2, 0, 0);
        Grid.SetColumn(icon, 0);
        grid.Children.Add(icon);

        var textStack = new StackPanel { Spacing = 3, VerticalAlignment = VerticalAlignment.Center };
        textStack.Children.Add(new TextBlock
        {
            Text = title,
            FontSize = 14,
            FontWeight = FontWeights.Medium,
            Foreground = new SolidColorBrush(_fgPrimary),
            TextWrapping = TextWrapping.Wrap,
        });
        textStack.Children.Add(new TextBlock
        {
            Text = description,
            FontSize = 12,
            Foreground = new SolidColorBrush(_fgSecondary),
            TextWrapping = TextWrapping.Wrap,
            LineHeight = 16.5,
        });
        if (extraBottomElement is not null)
        {
            textStack.Children.Add(extraBottomElement);
        }
        Grid.SetColumn(textStack, 1);
        grid.Children.Add(textStack);

        rightContent.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(rightContent, 2);
        grid.Children.Add(rightContent);

        return WrapInCardBorder(grid);
    }

    private Border WrapInCardBorder(UIElement child)
    {
        var borderBrush = new SolidColorBrush(_borderSubtle);
        var card = new Border
        {
            CornerRadius = new CornerRadius(6),
            Padding = new Thickness(16, 14, 16, 14),
            Background = new SolidColorBrush(_bgCard),
            BorderBrush = borderBrush,
            BorderThickness = new Thickness(1),
            HorizontalAlignment = HorizontalAlignment.Stretch,
            Child = child,
        };
        card.PointerEntered += (_, _) => borderBrush.Color = _borderHover;
        card.PointerExited += (_, _) => borderBrush.Color = _borderSubtle;
        return card;
    }
}
