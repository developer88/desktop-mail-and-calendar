using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.UI;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Text;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Shapes;
using Microsoft.Web.WebView2.Core;
using Windows.System;
using Windows.UI;
using WinRT.Interop;

namespace DesktopApps.Core;

public sealed class MainWindow : Window
{
    private const int HotkeyIdPrimary = 9001;
    private const int HotkeyIdTasks = 9002;

    private readonly DesktopAppConfig _config;
    private readonly AccountsState _accountsState;
    private readonly SingleInstanceManager _singleInstance;
    private readonly string[] _initialArgs;

    private readonly Grid _rootGrid = new();
    private readonly Grid _titleBarGrid = new() { Height = 32 };
    private readonly Border _dragArea = new() { Background = new SolidColorBrush(Colors.Transparent) };
    private readonly Button _backButton;
    private readonly Button _updatePill = new()
    {
        Visibility = Visibility.Collapsed,
        Foreground = new SolidColorBrush(Colors.White),
        Padding = new Thickness(9, 0, 10, 0),
        Height = 22,
        MinWidth = 0,
        MinHeight = 0,
        CornerRadius = new CornerRadius(11),
        BorderThickness = new Thickness(1),
        Margin = new Thickness(0, 0, 6, 0),
        VerticalAlignment = VerticalAlignment.Center,
    };
    private readonly Button _addAccountButton;
    private readonly StackPanel _avatarStack = new()
    {
        Orientation = Orientation.Horizontal,
        VerticalAlignment = VerticalAlignment.Center,
        Spacing = -6,
        Margin = new Thickness(4, 0, 8, 0),
    };
    private readonly Button _menuButton;
    private readonly ColumnDefinition _captionSpacerCol = new() { Width = new GridLength(138) };

    private readonly Grid _webViewHost = new();
    private readonly Dictionary<string, WebView2> _accountWebViews = new();
    private readonly WebView2 _subviewWebView = new() { Visibility = Visibility.Collapsed };
    private readonly Grid _offlineOverlay = new() { Visibility = Visibility.Collapsed };
    private TextBlock? _offlineDetailText;

    private AppWindow? _appWindow;
    private IntPtr _hwnd;
    private IntPtr _currentCustomIcon = IntPtr.Zero;
    private IntPtr _currentOverlayIcon = IntPtr.Zero;
    private Color _currentTitleBarFg = Color.FromArgb(255, 0x1F, 0x1F, 0x1F);
    private double _zoomFactor = 1.0;
    private bool _welcomeShown;
    private WelcomeWindow? _welcomeWindow;
    private SettingsWindow? _settingsWindow;
    private Flyout? _menuFlyout;
    private Button? _zoomResetButton;
    private UpdateCheckResult? _activeUpdate;
    private Win32InteropHelper.SubclassProc? _subclassProc;
    private Microsoft.UI.Dispatching.DispatcherQueueTimer? _midnightTimer;
    private int _lastCalendarDay = DateTime.Now.Day;
    private string? _lastAvatarStackSignature;
    private string? _lastAvatarStructureSignature;
    private readonly Dictionary<string, (Ellipse AccentRing, Ellipse UnreadDot, Button Btn)> _avatarItemRefs = new();

    public MainWindow(DesktopAppConfig config, SingleInstanceManager singleInstance, string[] initialArgs)
    {
        _config = config;
        _singleInstance = singleInstance;
        _initialArgs = initialArgs;
        _accountsState = AccountsStore.Load(config);
        if (string.IsNullOrWhiteSpace(DesktopAppConfig.DataDirectoryOverride))
        {
            foreach (var acc in _accountsState.Accounts)
            {
                acc.UnreadCount = 0;
            }
        }

        _backButton = CreateCaptionButton("back", "Back (Alt+Left)", 38);
        _addAccountButton = CreateCaptionButton("plus", "Add Google account", 46);
        _menuButton = CreateCaptionButton("menu", "Menu", 46);

        Title = config.Title;
        ExtendsContentIntoTitleBar = true;
        SystemBackdrop = new MicaBackdrop();

        _hwnd = WindowNative.GetWindowHandle(this);
        if (OperatingSystem.IsWindows())
        {
            AumidAndProtocolRegistrar.InitializeAumidAndWindowProperties(config, _hwnd);
        }

        var windowId = Win32Interop.GetWindowIdFromWindow(_hwnd);
        _appWindow = AppWindow.GetFromWindowId(windowId);
        _appWindow.Resize(Win32InteropHelper.ScaleDipSize(_hwnd, (int)config.Width, (int)config.Height));

        // Standard 32px Windows 11 titlebar keeps native Minimize, Maximize (with Snap Layouts), and Close buttons visible!
        _appWindow.TitleBar.PreferredHeightOption = TitleBarHeightOption.Standard;
        _appWindow.TitleBar.ButtonBackgroundColor = Colors.Transparent;
        _appWindow.TitleBar.ButtonInactiveBackgroundColor = Colors.Transparent;

        BuildLayout();
        ApplyTitleBarColors(config.Kind == AppKind.Calendar
            ? Color.FromArgb(255, 0xF8, 0xFA, 0xFD)
            : Colors.White);
        ConfigureIcons();
        ConfigureMenu();
        RefreshAccountSwitcher();
        InstallWindowSubclassAndHotkeys();
        StartMidnightIconTimer();
        RegisterKeyboardAccelerators();

        _rootGrid.Loaded += (_, _) => UpdateCaptionButtonsInset();
        _rootGrid.SizeChanged += (_, _) => UpdateCaptionButtonsInset();

        _singleInstance.ActivationReceived += args =>
        {
            DispatcherQueue.TryEnqueue(() => HandleActivation(args));
        };

        Closed += (_, _) =>
        {
            _midnightTimer?.Stop();
            UnregisterGlobalHotkeys();
            _welcomeWindow?.Close();
            _settingsWindow?.Close();
            if (_currentCustomIcon != IntPtr.Zero)
            {
                ThemeAndBadgeHelper.DestroyIcon(_currentCustomIcon);
                _currentCustomIcon = IntPtr.Zero;
            }
            if (_currentOverlayIcon != IntPtr.Zero)
            {
                Win32InteropHelper.SetTaskbarOverlayIcon(_hwnd, IntPtr.Zero, null);
                ThemeAndBadgeHelper.DestroyIcon(_currentOverlayIcon);
                _currentOverlayIcon = IntPtr.Zero;
            }
            _singleInstance.Dispose();
        };

        var isOfflinePreview = Array.Exists(initialArgs, a => a.Trim().Equals("--open-offline", StringComparison.OrdinalIgnoreCase));
        var isCaptureHarness = !string.IsNullOrWhiteSpace(DesktopAppConfig.DataDirectoryOverride);
        if (isOfflinePreview)
        {
            _offlineOverlay.Visibility = Visibility.Visible;
        }
        else if (!isCaptureHarness)
        {
            _ = ActivateAccountWebViewAsync(_accountsState.ActiveAccountId, initialArgs);
        }
        if (OperatingSystem.IsWindows() && string.IsNullOrWhiteSpace(DesktopAppConfig.DataDirectoryOverride))
        {
            JumpListHelper.ConfigureJumpList(config);
        }
        if (DesktopAppConfig.IsDebugPreviewMode)
        {
            SetUpdatePillPreview(true, "9.9.9-debug");
        }
        _ = CheckBackgroundUpdateAsync();
        ProcessDiagnosticDialogFlags(initialArgs);
    }

    private void ProcessDiagnosticDialogFlags(string[] args)
    {
        foreach (var raw in args)
        {
            var arg = raw.Trim();
            if (arg.Equals("--open-welcome", StringComparison.OrdinalIgnoreCase))
            {
                DispatcherQueue.TryEnqueue(() => OpenWelcomeWindow(isRevisit: false));
            }
            else if (arg.Equals("--open-offline", StringComparison.OrdinalIgnoreCase))
            {
                DispatcherQueue.TryEnqueue(() => _offlineOverlay.Visibility = Visibility.Visible);
            }
            else if (arg.StartsWith("--open-settings", StringComparison.OrdinalIgnoreCase))
            {
                var tabIdx = 0;
                var eq = arg.IndexOf('=');
                if (eq > 0)
                {
                    tabIdx = arg[(eq + 1)..].ToLowerInvariant() switch
                    {
                        "accounts" => 1,
                        "privacy" => 2,
                        "about" => 3,
                        _ => 0,
                    };
                }
                DispatcherQueue.TryEnqueue(() => OpenSettings(tabIdx));
            }
        }
    }

    private WebView2? ActiveWebView =>
        _accountWebViews.TryGetValue(_accountsState.ActiveAccountId, out var wv) ? wv : null;

    private Button CreateCaptionButton(string iconName, string tooltip, double width)
    {
        var btn = new Button
        {
            Content = BrandAssets.CreateSvgIcon(iconName, _currentTitleBarFg, iconName == "menu" ? 13 : 12),
            Width = width,
            Height = 32,
            Padding = new Thickness(0),
            BorderThickness = new Thickness(0),
            CornerRadius = new CornerRadius(0),
            VerticalAlignment = VerticalAlignment.Center,
        };
        ApplyCaptionHoverBrushes(btn, lightBackground: true);
        ToolTipService.SetToolTip(btn, tooltip);
        return btn;
    }

    private static void ApplyCaptionHoverBrushes(Button btn, bool lightBackground)
    {
        var tint = lightBackground ? (byte)0 : (byte)255;
        FluentStyles.ApplyButtonStateBrushes(
            btn,
            bgNormal: Colors.Transparent,
            bgHover: Color.FromArgb(lightBackground ? (byte)20 : (byte)38, tint, tint, tint),
            bgPressed: Color.FromArgb(lightBackground ? (byte)34 : (byte)58, tint, tint, tint),
            fgNormal: Colors.Transparent,
            fgHover: Colors.Transparent,
            borderNormal: Colors.Transparent,
            borderHover: Colors.Transparent);
    }

    private void BuildLayout()
    {
        _rootGrid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(32) });
        _rootGrid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

        // Exact order from shared/scripts/shell-titlebar.js:
        // [Back] [DragArea] [UpdatePill] [+ AddAccount] [AvatarStack] [Menu] [System Min/Max/Close Spacer]
        _titleBarGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto }); // 0: Back
        _titleBarGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) }); // 1: Drag
        _titleBarGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto }); // 2: Update pill
        _titleBarGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto }); // 3: + Add Account
        _titleBarGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto }); // 4: Avatar stack
        _titleBarGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto }); // 5: Menu
        _titleBarGrid.ColumnDefinitions.Add(_captionSpacerCol); // 6: System caption buttons inset

        _backButton.Visibility = Visibility.Collapsed;
        _backButton.Click += (_, _) => CloseSubview();
        Grid.SetColumn(_backButton, 0);
        _titleBarGrid.Children.Add(_backButton);

        Grid.SetColumn(_dragArea, 1);
        _titleBarGrid.Children.Add(_dragArea);

        var isCal = _config.Kind == AppKind.Calendar;
        FluentStyles.ApplyButtonStateBrushes(
            _updatePill,
            bgNormal: isCal ? Color.FromArgb(255, 0x16, 0xA3, 0x4A) : Color.FromArgb(255, 0xEA, 0x58, 0x0C),
            bgHover: isCal ? Color.FromArgb(255, 0x15, 0x80, 0x3D) : Color.FromArgb(255, 0xD9, 0x48, 0x0F),
            bgPressed: isCal ? Color.FromArgb(255, 0x16, 0x65, 0x34) : Color.FromArgb(255, 0xC2, 0x41, 0x0C),
            fgNormal: Colors.White,
            fgHover: Colors.White,
            borderNormal: Colors.Transparent,
            borderHover: Colors.Transparent);
        var pillElev = FluentStyles.CreateAccentElevationBrush();
        _updatePill.BorderBrush = pillElev;
        _updatePill.Resources["ButtonBorderBrush"] = pillElev;
        _updatePill.Resources["ButtonBorderBrushPointerOver"] = pillElev;
        _updatePill.Click += (_, _) =>
        {
            if (_activeUpdate is null) return;
            if (!string.IsNullOrEmpty(_activeUpdate.StagedInstallerPath)
                && UpdateChecker.LaunchStagedUpdateInstaller(_activeUpdate.StagedInstallerPath))
            {
                Application.Current.Exit();
                return;
            }
            if (!string.IsNullOrWhiteSpace(_activeUpdate.ReleaseUrl))
            {
                AutostartAndAssociationHelper.OpenExternalUrl(_activeUpdate.ReleaseUrl);
            }
        };
        Grid.SetColumn(_updatePill, 2);
        _titleBarGrid.Children.Add(_updatePill);

        // Clicking + directly adds a new Google account (exact main behavior!)
        _addAccountButton.Click += (_, _) => AddNewAccount();
        Grid.SetColumn(_addAccountButton, 3);
        _titleBarGrid.Children.Add(_addAccountButton);

        Grid.SetColumn(_avatarStack, 4);
        _titleBarGrid.Children.Add(_avatarStack);

        Grid.SetColumn(_menuButton, 5);
        _titleBarGrid.Children.Add(_menuButton);

        Grid.SetRow(_titleBarGrid, 0);
        _rootGrid.Children.Add(_titleBarGrid);

        _webViewHost.Background = new SolidColorBrush(_config.Kind == AppKind.Calendar
            ? Colors.White
            : Color.FromArgb(255, 0xF3, 0xF3, 0xF3));
        Grid.SetRow(_webViewHost, 1);
        _rootGrid.Children.Add(_webViewHost);

        Grid.SetRow(_subviewWebView, 1);
        _rootGrid.Children.Add(_subviewWebView);

        BuildOfflineSplashOverlay();
        Grid.SetRow(_offlineOverlay, 1);
        _rootGrid.Children.Add(_offlineOverlay);

        Content = _rootGrid;
        SetTitleBar(_dragArea);
    }

    private void BuildOfflineSplashOverlay()
    {
        var isCalendar = _config.Kind == AppKind.Calendar;
        var accent = isCalendar
            ? Color.FromArgb(255, 0x16, 0xA3, 0x4A)
            : Color.FromArgb(255, 0xEA, 0x58, 0x0C);
        var service = isCalendar ? "Calendar" : "Mail";

        _offlineOverlay.Background = new SolidColorBrush(Color.FromArgb(255, 0xF3, 0xF3, 0xF3));

        var cardStack = new StackPanel
        {
            Spacing = 12,
            HorizontalAlignment = HorizontalAlignment.Center,
        };
        cardStack.Children.Add(BrandAssets.CreateBrandLogoImage(_config, 72));
        cardStack.Children.Add(new TextBlock
        {
            Text = _config.Title,
            FontSize = 22,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(Color.FromArgb(255, 0x0F, 0x17, 0x2A)),
            HorizontalAlignment = HorizontalAlignment.Center,
        });
        cardStack.Children.Add(new TextBlock
        {
            Text = "No internet connection detected.",
            FontSize = 13.5,
            Foreground = new SolidColorBrush(Color.FromArgb(255, 0x64, 0x74, 0x8B)),
            HorizontalAlignment = HorizontalAlignment.Center,
        });

        _offlineDetailText = new TextBlock
        {
            Text = $"Unable to connect to {service} servers.",
            FontSize = 12.5,
            Foreground = new SolidColorBrush(Color.FromArgb(255, 0x47, 0x55, 0x69)),
            HorizontalAlignment = HorizontalAlignment.Center,
            TextWrapping = TextWrapping.Wrap,
        };
        var msgBox = new Border
        {
            CornerRadius = new CornerRadius(6),
            Padding = new Thickness(18, 10, 18, 10),
            Margin = new Thickness(0, 4, 0, 4),
            Background = new SolidColorBrush(Color.FromArgb(255, 0xFA, 0xFA, 0xFA)),
            BorderBrush = new SolidColorBrush(Color.FromArgb(24, 0, 0, 0)),
            BorderThickness = new Thickness(1),
            Child = _offlineDetailText,
        };
        cardStack.Children.Add(msgBox);

        var retryRow = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
        retryRow.Children.Add(BrandAssets.CreateSvgIcon("reload", Colors.White, 13));
        retryRow.Children.Add(new TextBlock
        {
            Text = "Retry Connection",
            FontSize = 13,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(Colors.White),
        });

        var accentHover = isCalendar ? Color.FromArgb(255, 0x15, 0x80, 0x3D) : Color.FromArgb(255, 0xC2, 0x41, 0x0C);
        var accentPressed = isCalendar ? Color.FromArgb(255, 0x14, 0x53, 0x2D) : Color.FromArgb(255, 0x9A, 0x34, 0x12);
        var retryBtn = FluentStyles.CreateAccentButton(retryRow, accent, accentHover, accentPressed, height: 36, cornerRadius: 6);
        retryBtn.HorizontalAlignment = HorizontalAlignment.Center;
        retryBtn.Click += (_, _) =>
        {
            _offlineOverlay.Visibility = Visibility.Collapsed;
            if (ActiveWebView is { } wv)
            {
                if (wv.Source is null || wv.Source.AbsoluteUri == "about:blank")
                {
                    wv.Source = new Uri(_config.InitialUrl);
                }
                else
                {
                    wv.Reload();
                }
            }
        };
        cardStack.Children.Add(retryBtn);

        var card = new Border
        {
            Width = 396,
            Padding = new Thickness(32, 34, 32, 32),
            CornerRadius = new CornerRadius(8),
            Background = new SolidColorBrush(Colors.White),
            BorderBrush = new SolidColorBrush(Color.FromArgb(20, 0, 0, 0)),
            BorderThickness = new Thickness(1),
            HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center,
            Child = cardStack,
        };

        _offlineOverlay.Children.Add(card);
    }

    private void RegisterKeyboardAccelerators()
    {
        void AddAccel(VirtualKey key, VirtualKeyModifiers mods, Action action)
        {
            var accel = new KeyboardAccelerator { Key = key, Modifiers = mods };
            accel.Invoked += (_, e) =>
            {
                e.Handled = true;
                action();
            };
            _rootGrid.KeyboardAccelerators.Add(accel);
        }

        AddAccel(VirtualKey.R, VirtualKeyModifiers.Control, () => ActiveWebView?.Reload());
        AddAccel(VirtualKey.F5, VirtualKeyModifiers.None, () => ActiveWebView?.Reload());
        AddAccel(VirtualKey.F11, VirtualKeyModifiers.None, ToggleFullscreen);
        AddAccel(VirtualKey.Left, VirtualKeyModifiers.Menu, () =>
        {
            if (_subviewWebView.Visibility == Visibility.Visible) CloseSubview();
        });
        AddAccel(VirtualKey.Add, VirtualKeyModifiers.Control, () => SetZoom(_zoomFactor + 0.1));
        AddAccel(VirtualKey.Subtract, VirtualKeyModifiers.Control, () => SetZoom(_zoomFactor - 0.1));
        AddAccel(VirtualKey.Number0, VirtualKeyModifiers.Control, () => SetZoom(1.0));
    }

    private void UpdateCaptionButtonsInset()
    {
        if (_appWindow is null || _rootGrid.XamlRoot is null) return;
        var scale = _rootGrid.XamlRoot.RasterizationScale;
        if (scale <= 0) scale = 1.0;
        var rightInsetDip = _appWindow.TitleBar.RightInset / scale;
        _captionSpacerCol.Width = new GridLength(rightInsetDip > 40 ? rightInsetDip : 138);
    }

    private void ConfigureIcons()
    {
        _appWindow?.SetIcon(BrandAssets.EnsureAppIcoPath(_config));
        if (_config.Kind == AppKind.Calendar)
        {
            UpdateCalendarDayIcon();
        }
    }

    private void UpdateCalendarDayIcon()
    {
        if (_config.Kind != AppKind.Calendar) return;
        var newIcon = ThemeAndBadgeHelper.CreateCalendarDayHIcon(DateTime.Now.Day);
        ThemeAndBadgeHelper.SetWindowIcon(_hwnd, newIcon);
        if (_currentCustomIcon != IntPtr.Zero)
        {
            ThemeAndBadgeHelper.DestroyIcon(_currentCustomIcon);
        }
        _currentCustomIcon = newIcon;
    }

    private void StartMidnightIconTimer()
    {
        if (_config.Kind != AppKind.Calendar) return;
        _midnightTimer = DispatcherQueue.CreateTimer();
        _midnightTimer.Interval = TimeSpan.FromMinutes(1);
        _midnightTimer.Tick += (_, _) =>
        {
            var today = DateTime.Now.Day;
            if (today != _lastCalendarDay)
            {
                _lastCalendarDay = today;
                UpdateCalendarDayIcon();
            }
        };
        _midnightTimer.Start();
    }

    private void InstallWindowSubclassAndHotkeys()
    {
        if (_subclassProc is null)
        {
            _subclassProc = WindowSubclassProc;
            Win32InteropHelper.SetWindowSubclass(_hwnd, _subclassProc, 1, 0);
        }
        ApplyGlobalHotkeys();
    }

    private (bool PrimaryOk, string? PrimaryErr, bool TasksOk, string? TasksErr) ApplyGlobalHotkeys()
    {
        Win32InteropHelper.UnregisterHotKey(_hwnd, HotkeyIdPrimary);
        Win32InteropHelper.UnregisterHotKey(_hwnd, HotkeyIdTasks);

        var primaryOk = true;
        string? primaryErr = null;
        if (_accountsState.GlobalHotkeyEnabled)
        {
            var sc = _accountsState.EffectivePrimaryHotkey(_config.Kind);
            if (!HotkeyParser.TryParse(sc, out var parsed, out var err) || parsed is null)
            {
                primaryOk = false;
                primaryErr = err;
            }
            else if (!Win32InteropHelper.RegisterHotKey(_hwnd, HotkeyIdPrimary, parsed.Modifiers | Win32InteropHelper.MOD_NOREPEAT, parsed.Vk))
            {
                primaryOk = false;
                primaryErr = $"Shortcut '{parsed.Canonical}' is already in use by another app.";
            }
        }

        var tasksOk = true;
        string? tasksErr = null;
        if (_config.Kind == AppKind.Calendar && _accountsState.TasksHotkeyEnabled)
        {
            var sc = _accountsState.EffectiveTasksHotkey();
            if (!HotkeyParser.TryParse(sc, out var parsed, out var err) || parsed is null)
            {
                tasksOk = false;
                tasksErr = err;
            }
            else if (!Win32InteropHelper.RegisterHotKey(_hwnd, HotkeyIdTasks, parsed.Modifiers | Win32InteropHelper.MOD_NOREPEAT, parsed.Vk))
            {
                tasksOk = false;
                tasksErr = $"Shortcut '{parsed.Canonical}' is already in use by another app.";
            }
        }

        return (primaryOk, primaryErr, tasksOk, tasksErr);
    }

    private void UnregisterGlobalHotkeys()
    {
        Win32InteropHelper.UnregisterHotKey(_hwnd, HotkeyIdPrimary);
        Win32InteropHelper.UnregisterHotKey(_hwnd, HotkeyIdTasks);
        if (_subclassProc is not null)
        {
            Win32InteropHelper.RemoveWindowSubclass(_hwnd, _subclassProc, 1);
            _subclassProc = null;
        }
    }

    private IntPtr WindowSubclassProc(IntPtr hWnd, uint uMsg, IntPtr wParam, IntPtr lParam, UIntPtr uIdSubclass, UIntPtr dwRefData)
    {
        if (uMsg == Win32InteropHelper.WM_GETMINMAXINFO && lParam != IntPtr.Zero)
        {
            var scale = Win32InteropHelper.GetDpiScale(hWnd);
            var mmi = Marshal.PtrToStructure<Win32InteropHelper.MINMAXINFO>(lParam);
            mmi.ptMinTrackSize.X = (int)Math.Round(_config.MinWidth * scale);
            mmi.ptMinTrackSize.Y = (int)Math.Round(_config.MinHeight * scale);
            Marshal.StructureToPtr(mmi, lParam, false);
            return IntPtr.Zero;
        }

        if (uMsg == Win32InteropHelper.WM_HOTKEY)
        {
            var id = wParam.ToInt32();
            DispatcherQueue.TryEnqueue(() =>
            {
                FocusMainWindow();
                if (ActiveWebView is not { } wv) return;

                if (_config.Kind == AppKind.Mail && id == HotkeyIdPrimary)
                {
                    var curUrl = wv.Source?.AbsoluteUri ?? "";
                    if (!NavigationPolicy.IsAuthFlow(curUrl))
                    {
                        wv.Source = new Uri("https://mail.google.com/mail/u/0/#inbox?compose=new");
                    }
                }
                else if (_config.Kind == AppKind.Calendar)
                {
                    var target = HotkeyParser.CalendarViewTargetUrl(wv.Source?.AbsoluteUri, tasksView: id == HotkeyIdTasks);
                    if (!string.IsNullOrEmpty(target))
                    {
                        wv.Source = new Uri(target);
                    }
                }
            });
        }

        return Win32InteropHelper.DefSubclassProc(hWnd, uMsg, wParam, lParam);
    }

    private void FocusMainWindow()
    {
        if (_appWindow?.Presenter is OverlappedPresenter p && p.State == OverlappedPresenterState.Minimized)
        {
            p.Restore();
        }
        _appWindow?.Show();
        Activate();
    }

    private void ConfigureMenu()
    {
        var isDark = Application.Current.RequestedTheme == ApplicationTheme.Dark;
        var fg = isDark ? Color.FromArgb(255, 0xF3, 0xF3, 0xF3) : Color.FromArgb(255, 0x1F, 0x1F, 0x1F);
        var fgIcon = isDark ? Color.FromArgb(255, 0xC4, 0xC7, 0xC5) : Color.FromArgb(255, 0x5F, 0x63, 0x68);
        var exitRed = Color.FromArgb(255, 0xD9, 0x30, 0x25);

        var panel = new StackPanel { Spacing = 1, Width = 216 };

        panel.Children.Add(CreateMenuRow("reload", "Reload", "Ctrl+R", fgIcon, fg, () =>
        {
            _menuFlyout?.Hide();
            ActiveWebView?.Reload();
        }));

        // Inline Zoom Row matching 18-floating-menu.png / shell.css .desktop-fmenu-zoom-controls
        var zoomRow = new Grid { Padding = new Thickness(8, 2, 6, 2), ColumnSpacing = 8, Height = 32 };
        zoomRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        zoomRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        zoomRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var zIcon = BrandAssets.CreateSvgIcon("zoom", fgIcon, 15);
        zIcon.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(zIcon, 0);
        zoomRow.Children.Add(zIcon);

        var zLabel = new TextBlock { Text = "Zoom", FontSize = 13, Foreground = new SolidColorBrush(fg), VerticalAlignment = VerticalAlignment.Center };
        Grid.SetColumn(zLabel, 1);
        zoomRow.Children.Add(zLabel);

        var zoomOutBtn = new Button
        {
            Content = "−",
            Width = 24,
            Height = 22,
            CornerRadius = new CornerRadius(11),
            Padding = new Thickness(0),
            FontSize = 14,
            Background = new SolidColorBrush(Colors.Transparent),
            BorderThickness = new Thickness(0),
        };
        zoomOutBtn.Click += (_, _) => SetZoom(_zoomFactor - 0.1);

        _zoomResetButton = new Button
        {
            Content = "100%",
            MinWidth = 42,
            Height = 22,
            Padding = new Thickness(4, 0, 4, 0),
            FontSize = 11.5,
            FontWeight = FontWeights.SemiBold,
            Background = new SolidColorBrush(Colors.Transparent),
            BorderThickness = new Thickness(0),
        };
        _zoomResetButton.Click += (_, _) => SetZoom(1.0);
        ToolTipService.SetToolTip(_zoomResetButton, "Reset Zoom (Ctrl+0)");

        var zoomInBtn = new Button
        {
            Content = "+",
            Width = 24,
            Height = 22,
            CornerRadius = new CornerRadius(11),
            Padding = new Thickness(0),
            FontSize = 14,
            Background = new SolidColorBrush(Colors.Transparent),
            BorderThickness = new Thickness(0),
        };
        zoomInBtn.Click += (_, _) => SetZoom(_zoomFactor + 0.1);

        var zoomPill = new Border
        {
            CornerRadius = new CornerRadius(14),
            Padding = new Thickness(2),
            Background = new SolidColorBrush(isDark ? Color.FromArgb(255, 0x14, 0x15, 0x17) : Color.FromArgb(255, 0xF3, 0xF5, 0xF9)),
            BorderBrush = new SolidColorBrush(Color.FromArgb(22, isDark ? (byte)255 : (byte)0, isDark ? (byte)255 : (byte)0, isDark ? (byte)255 : (byte)0)),
            BorderThickness = new Thickness(1),
            Child = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                Spacing = 2,
                Children = { zoomOutBtn, _zoomResetButton, zoomInBtn },
            },
        };
        Grid.SetColumn(zoomPill, 2);
        zoomRow.Children.Add(zoomPill);
        panel.Children.Add(zoomRow);

        panel.Children.Add(CreateMenuRow("fullscreen", "Fullscreen", "F11", fgIcon, fg, () =>
        {
            _menuFlyout?.Hide();
            ToggleFullscreen();
        }));

        panel.Children.Add(new MenuFlyoutSeparator { Margin = new Thickness(6, 3, 6, 3) });

        panel.Children.Add(CreateMenuRow("gear", "Settings...", "", fgIcon, fg, () =>
        {
            _menuFlyout?.Hide();
            OpenSettings(0);
        }));

        panel.Children.Add(CreateMenuRow("info", "About", "", fgIcon, fg, () =>
        {
            _menuFlyout?.Hide();
            OpenSettings(3);
        }));

        panel.Children.Add(new MenuFlyoutSeparator { Margin = new Thickness(6, 3, 6, 3) });

        panel.Children.Add(CreateMenuRow("exit", "Exit", "Alt+F4", exitRed, exitRed, () =>
        {
            _menuFlyout?.Hide();
            Close();
        }));

        _menuFlyout = new Flyout
        {
            Placement = Microsoft.UI.Xaml.Controls.Primitives.FlyoutPlacementMode.BottomEdgeAlignedRight,
            Content = panel,
        };
        _menuButton.Flyout = _menuFlyout;
    }

    private static Button CreateMenuRow(string iconName, string text, string kbdHint, Color iconColor, Color textColor, Action onClick)
    {
        var row = new Grid { HorizontalAlignment = HorizontalAlignment.Stretch, ColumnSpacing = 9 };
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var icon = BrandAssets.CreateSvgIcon(iconName, iconColor, 14);
        icon.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(icon, 0);
        row.Children.Add(icon);

        var label = new TextBlock
        {
            Text = text,
            FontSize = 12.5,
            Foreground = new SolidColorBrush(textColor),
            VerticalAlignment = VerticalAlignment.Center,
        };
        Grid.SetColumn(label, 1);
        row.Children.Add(label);

        if (!string.IsNullOrEmpty(kbdHint))
        {
            var kbd = new TextBlock
            {
                Text = kbdHint,
                FontSize = 11,
                Foreground = new SolidColorBrush(iconColor),
                VerticalAlignment = VerticalAlignment.Center,
            };
            Grid.SetColumn(kbd, 2);
            row.Children.Add(kbd);
        }

        var btn = new Button
        {
            Content = row,
            Height = 30,
            HorizontalAlignment = HorizontalAlignment.Stretch,
            HorizontalContentAlignment = HorizontalAlignment.Stretch,
            Padding = new Thickness(8, 0, 8, 0),
            BorderThickness = new Thickness(0),
            CornerRadius = new CornerRadius(6),
        };
        var isDangerRow = textColor.R > 180 && textColor.G < 90;
        var hoverTint = Application.Current.RequestedTheme == ApplicationTheme.Dark ? (byte)255 : (byte)0;
        FluentStyles.ApplyButtonStateBrushes(
            btn,
            bgNormal: Colors.Transparent,
            bgHover: isDangerRow ? Color.FromArgb(22, 220, 38, 38) : Color.FromArgb(13, hoverTint, hoverTint, hoverTint),
            bgPressed: isDangerRow ? Color.FromArgb(40, 220, 38, 38) : Color.FromArgb(24, hoverTint, hoverTint, hoverTint),
            fgNormal: textColor,
            fgHover: textColor,
            borderNormal: Colors.Transparent,
            borderHover: Colors.Transparent);
        btn.Click += (_, _) => onClick();
        return btn;
    }

    public static string ComputeAccountSwitcherSignature(AccountsState state, AppKind kind, bool isDarkBar)
    {
        if (state.Accounts.Count <= 1)
        {
            return "collapsed";
        }
        var parts = new List<string>(state.Accounts.Count + 2)
        {
            isDarkBar ? "dark" : "light",
            state.ActiveAccountId
        };
        for (var i = 0; i < state.Accounts.Count; i++)
        {
            var a = state.Accounts[i];
            var hasUnread = kind == AppKind.Mail && a.UnreadCount > 0;
            var unreadTip = hasUnread ? a.UnreadCount.ToString() : "0";
            parts.Add($"{a.Id}|{a.Email}|{a.Name}|{a.AvatarUrl}|{unreadTip}");
        }
        return string.Join(";", parts);
    }

    public static string ComputeAvatarStructureSignature(AccountsState state, bool isDarkBar)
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

    private void RefreshAccountSwitcher()
    {
        var isDarkBar = _currentTitleBarFg == Colors.White;
        var sig = ComputeAccountSwitcherSignature(_accountsState, _config.Kind, isDarkBar);
        if (string.Equals(_lastAvatarStackSignature, sig, StringComparison.Ordinal))
        {
            return;
        }
        _lastAvatarStackSignature = sig;

        var structSig = ComputeAvatarStructureSignature(_accountsState, isDarkBar);
        if (string.Equals(_lastAvatarStructureSignature, structSig, StringComparison.Ordinal)
            && _accountsState.Accounts.Count > 1
            && _avatarItemRefs.Count == _accountsState.Accounts.Count)
        {
            for (var i = 0; i < _accountsState.Accounts.Count; i++)
            {
                var acc = _accountsState.Accounts[i];
                if (_avatarItemRefs.TryGetValue(acc.Id, out var refs))
                {
                    var isActive = acc.Id == _accountsState.ActiveAccountId;
                    var hasUnread = _config.Kind == AppKind.Mail && acc.UnreadCount > 0;
                    refs.AccentRing.Opacity = isActive ? 1.0 : 0.0;
                    refs.UnreadDot.Visibility = hasUnread ? Visibility.Visible : Visibility.Collapsed;
                    var unreadTip = hasUnread ? $" ({acc.UnreadCount} unread)" : "";
                    ToolTipService.SetToolTip(refs.Btn, $"{acc.DisplayLabel}{unreadTip}");
                }
            }
            return;
        }
        _lastAvatarStructureSignature = structSig;
        _avatarItemRefs.Clear();

        _avatarStack.Children.Clear();
        if (_accountsState.Accounts.Count <= 1)
        {
            _avatarStack.Visibility = Visibility.Collapsed;
            return;
        }

        _avatarStack.Visibility = Visibility.Visible;
        var ringSeparator = isDarkBar ? Color.FromArgb(255, 0x20, 0x20, 0x20) : Colors.White;
        Color[] palette =
        [
            Color.FromArgb(255, 0x25, 0x63, 0xEB),
            Color.FromArgb(255, 0x0D, 0x94, 0x88),
            Color.FromArgb(255, 0xEA, 0x58, 0x0C),
            Color.FromArgb(255, 0x7C, 0x3A, 0xED),
        ];

        for (var i = 0; i < _accountsState.Accounts.Count; i++)
        {
            var acc = _accountsState.Accounts[i];
            var initials = acc.GetInitials(i);
            var isActive = acc.Id == _accountsState.ActiveAccountId;
            var hasUnread = _config.Kind == AppKind.Mail && acc.UnreadCount > 0;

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
                StrokeThickness = 2,
                Opacity = isActive ? 1.0 : 0.0,
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
            };
            avatarContent.Children.Add(accentRing);

            avatarContent.Children.Add(new Ellipse
            {
                Width = 20,
                Height = 20,
                Fill = new SolidColorBrush(ringSeparator),
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center,
            });

            avatarContent.Children.Add(new Ellipse
            {
                Width = 18,
                Height = 18,
                Fill = new SolidColorBrush(palette[i % palette.Length]),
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

            if (!string.IsNullOrWhiteSpace(acc.AvatarUrl) && Uri.TryCreate(acc.AvatarUrl, UriKind.Absolute, out var avatarUri)
                && (avatarUri.Scheme == Uri.UriSchemeHttps || avatarUri.Scheme == Uri.UriSchemeHttp))
            {
                avatarContent.Children.Add(new Ellipse
                {
                    Width = 18,
                    Height = 18,
                    HorizontalAlignment = HorizontalAlignment.Center,
                    VerticalAlignment = VerticalAlignment.Center,
                    Fill = new ImageBrush
                    {
                        ImageSource = new BitmapImage(avatarUri)
                        {
                            DecodePixelWidth = 48,
                            DecodePixelHeight = 48,
                        },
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
            };
            FluentStyles.ApplyButtonStateBrushes(btn, Colors.Transparent, Colors.Transparent, Colors.Transparent, Colors.White, Colors.White, Colors.Transparent, Colors.Transparent);
            var baseZ = 20 - i;
            Canvas.SetZIndex(btn, baseZ);
            var id = acc.Id;
            btn.PointerEntered += (_, _) =>
            {
                var currentlyActive = id == _accountsState.ActiveAccountId;
                accentRing.Opacity = currentlyActive ? 1.0 : 0.75;
                Canvas.SetZIndex(btn, 50);
            };
            btn.PointerExited += (_, _) =>
            {
                var currentlyActive = id == _accountsState.ActiveAccountId;
                accentRing.Opacity = currentlyActive ? 1.0 : 0.0;
                Canvas.SetZIndex(btn, baseZ);
            };
            btn.Click += (_, _) => SwitchAccount(id);

            var unreadTip = hasUnread ? $" ({acc.UnreadCount} unread)" : "";
            ToolTipService.SetToolTip(btn, $"{acc.DisplayLabel}{unreadTip}");
            _avatarItemRefs[id] = (accentRing, dot, btn);
            _avatarStack.Children.Add(btn);
        }
    }

    private void SetZoom(double factor)
    {
        _zoomFactor = Math.Clamp(Math.Round(factor, 2), 0.5, 2.5);
        if (_zoomResetButton is not null)
        {
            _zoomResetButton.Content = $"{Math.Round(_zoomFactor * 100)}%";
        }
        if (ActiveWebView?.CoreWebView2 is not null)
        {
            _ = ActiveWebView.ExecuteScriptAsync($"if(document.body) document.body.style.zoom = '{_zoomFactor:0.##}';");
        }
    }

    private void ToggleFullscreen()
    {
        if (_appWindow is null) return;
        _appWindow.SetPresenter(_appWindow.Presenter.Kind == AppWindowPresenterKind.FullScreen
            ? AppWindowPresenterKind.Overlapped
            : AppWindowPresenterKind.FullScreen);
    }

    private async Task ActivateAccountWebViewAsync(string accountId, string[]? args = null)
    {
        foreach (var kv in _accountWebViews)
        {
            kv.Value.Visibility = kv.Key == accountId ? Visibility.Visible : Visibility.Collapsed;
        }

        if (_accountWebViews.ContainsKey(accountId))
        {
            return;
        }

        var account = _accountsState.Accounts.Find(a => a.Id == accountId) ?? _accountsState.ActiveAccount;
        var profileDir = _accountsState.GetProfileDirectory(_config, account);
        Directory.CreateDirectory(profileDir);

        var webView = new WebView2();
        _accountWebViews[accountId] = webView;
        _webViewHost.Children.Add(webView);

        var env = await CoreWebView2Environment.CreateWithOptionsAsync(null, profileDir, null);
        await webView.EnsureCoreWebView2Async(env);
        ConfigureCoreWebView(webView.CoreWebView2, accountId, isSubview: false);

        await webView.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(
            ContentScriptLoader.BuildWebViewBridgeScript(_config.Kind));

        var initialTarget = (args is not null ? ProtocolHandler.ResolveActivationUrl(args, _config.Kind) : null)
            ?? _config.InitialUrl;
        webView.Source = new Uri(initialTarget);

        if (_subviewWebView.CoreWebView2 is null)
        {
            await _subviewWebView.EnsureCoreWebView2Async(env);
            if (_subviewWebView.CoreWebView2 is { } subCore)
            {
                ConfigureCoreWebView(subCore, accountId, isSubview: true);
            }
        }

        if (!_welcomeShown && _config.IsFirstRun())
        {
            _welcomeShown = true;
            OpenWelcomeWindow(isRevisit: false);
        }
    }

    private void OpenWelcomeWindow(bool isRevisit = true)
    {
        if (_welcomeWindow is not null)
        {
            _welcomeWindow.Activate();
            return;
        }
        _welcomeWindow = new WelcomeWindow(_config, isRevisit, () => _welcomeWindow = null);
        _welcomeWindow.Activate();
    }

    private void OpenSettings(int tabIndex)
    {
        if (_settingsWindow is not null)
        {
            var tabId = tabIndex switch { 1 => "accounts", 2 => "privacy", 3 => "about", _ => "general" };
            _settingsWindow.SelectTab(tabId);
            _settingsWindow.Activate();
            return;
        }

        _settingsWindow = new SettingsWindow(
            _config,
            _accountsState,
            tabIndex,
            onStateChanged: () =>
            {
                RefreshAccountSwitcher();
                UpdateUnreadBadge();
            },
            onSwitchAccount: SwitchAccount,
            onAddAccount: AddNewAccount,
            onOpenWelcome: () => OpenWelcomeWindow(isRevisit: true),
            onApplyHotkeys: ApplyGlobalHotkeys,
            onFocusParentApp: () => DispatcherQueue.TryEnqueue(FocusMainWindow),
            onPreviewErrorPage: detail => DispatcherQueue.TryEnqueue(() =>
            {
                PreviewErrorPage(detail);
                FocusMainWindow();
            }),
            onClearErrorPage: () => DispatcherQueue.TryEnqueue(() =>
            {
                SetOfflinePreview(false);
                FocusMainWindow();
            }));
        _settingsWindow.Closed += (_, _) => _settingsWindow = null;
        _settingsWindow.Activate();
    }

    private void ConfigureCoreWebView(CoreWebView2 core, string accountId, bool isSubview)
    {
        core.Settings.UserAgent = _config.UserAgent;
        core.Settings.AreDevToolsEnabled = true;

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
            if (cat == UrlCategory.Mailto && _config.Kind == AppKind.Mail)
            {
                var mailto = ProtocolHandler.ParseMailtoUrl(args.Uri);
                if (mailto is not null)
                {
                    args.Cancel = true;
                    core.Navigate(ProtocolHandler.ToMailComposeUrl(mailto));
                    return;
                }
            }
            else if (cat == UrlCategory.Webcal && _config.Kind == AppKind.Calendar)
            {
                args.Cancel = true;
                core.Navigate(ProtocolHandler.ToCalendarSubscribeUrl(args.Uri));
                return;
            }
            else if (cat == UrlCategory.External)
            {
                // Never kick Google SSO / 2FA / passkey redirects out to the external browser while signing in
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
            else
            {
                AutostartAndAssociationHelper.OpenExternalUrl(args.Uri);
            }
        };

        core.NavigationCompleted += (_, args) =>
        {
            if (isSubview || accountId != _accountsState.ActiveAccountId) return;
            if (!args.IsSuccess && args.WebErrorStatus is CoreWebView2WebErrorStatus.Disconnected
                or CoreWebView2WebErrorStatus.HostNameNotResolved
                or CoreWebView2WebErrorStatus.ConnectionAborted
                or CoreWebView2WebErrorStatus.ConnectionReset
                or CoreWebView2WebErrorStatus.Timeout
                or CoreWebView2WebErrorStatus.CannotConnect)
            {
                _offlineOverlay.Visibility = Visibility.Visible;
            }
            else if (args.IsSuccess)
            {
                _offlineOverlay.Visibility = Visibility.Collapsed;
            }
        };

        core.WebMessageReceived += (_, args) =>
        {
            HandleWebMessage(accountId, args.TryGetWebMessageAsString());
        };
    }

    private void OpenSubview(string uri)
    {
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
                    account.UnreadCount = ThemeAndBadgeHelper.ParseUnreadCountFromTitle(title) ?? 0;
                    AccountsStore.Save(_config, _accountsState);
                    RefreshAccountSwitcher();
                    UpdateUnreadBadge();
                }
            }
            else if (type == "theme_changed" && accountId == _accountsState.ActiveAccountId && root.TryGetProperty("payload", out var themePayload))
            {
                var bgStr = themePayload.TryGetProperty("backgroundColor", out var b) ? b.GetString() : null;
                if (TryParseCssRgb(bgStr, out var bgColor))
                {
                    ApplyTitleBarColors(bgColor);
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

    private async Task CheckBackgroundUpdateAsync()
    {
        if (!string.IsNullOrWhiteSpace(DesktopAppConfig.DataDirectoryOverride))
        {
            return;
        }
        var currentVersion = DesktopAppConfig.GetVersionString();
        var res = await UpdateChecker.CheckForUpdatesAsync(_config, currentVersion, stageInstaller: true);
        if (res.UpdateAvailable)
        {
            _activeUpdate = res;
            DispatcherQueue.TryEnqueue(() =>
            {
                _updatePill.Content = BuildUpdatePillContent();
                ToolTipService.SetToolTip(_updatePill, !string.IsNullOrEmpty(res.StagedInstallerPath)
                    ? $"Restart to update (v{res.LatestVersion})"
                    : $"Update available (v{res.LatestVersion})");
                _updatePill.Visibility = Visibility.Visible;
            });
        }
    }

    private void ApplyTitleBarColors(Color bgColor)
    {
        _titleBarGrid.Background = new SolidColorBrush(bgColor);

        var luminance = (0.299 * bgColor.R + 0.587 * bgColor.G + 0.114 * bgColor.B) / 255.0;
        var fg = luminance < 0.55 ? Colors.White : Color.FromArgb(255, 0x1F, 0x1F, 0x1F);
        _currentTitleBarFg = fg;

        foreach (var cb in new[] { _backButton, _addAccountButton, _menuButton })
        {
            ApplyCaptionHoverBrushes(cb, lightBackground: luminance >= 0.55);
        }
        _backButton.Content = BrandAssets.CreateSvgIcon("back", fg, 12);
        _addAccountButton.Content = BrandAssets.CreateSvgIcon("plus", fg, 12);
        _menuButton.Content = BrandAssets.CreateSvgIcon("menu", fg, 13);

        if (_appWindow is not null)
        {
            _appWindow.TitleBar.ButtonForegroundColor = fg;
            _appWindow.TitleBar.ButtonInactiveForegroundColor = Color.FromArgb(160, fg.R, fg.G, fg.B);
            _appWindow.TitleBar.ButtonHoverBackgroundColor = luminance < 0.55
                ? Color.FromArgb(35, 255, 255, 255)
                : Color.FromArgb(20, 0, 0, 0);
            _appWindow.TitleBar.ButtonHoverForegroundColor = fg;
        }
    }

    private static bool TryParseCssRgb(string? css, out Color color)
    {
        color = Colors.White;
        if (string.IsNullOrWhiteSpace(css)) return false;
        var s = css.Trim();
        if (!s.StartsWith("rgb(", StringComparison.OrdinalIgnoreCase) && !s.StartsWith("rgba(", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }
        var open = s.IndexOf('(');
        var close = s.LastIndexOf(')');
        if (open < 0 || close <= open) return false;
        var parts = s[(open + 1)..close].Split(',');
        if (parts.Length < 3) return false;
        if (byte.TryParse(parts[0].Trim(), out var r)
            && byte.TryParse(parts[1].Trim(), out var g)
            && byte.TryParse(parts[2].Trim(), out var b))
        {
            color = Color.FromArgb(255, r, g, b);
            return true;
        }
        return false;
    }

    public void SetOfflinePreview(bool offline)
    {
        if (offline && _offlineDetailText is not null)
        {
            var service = _config.Kind == AppKind.Calendar ? "Calendar" : "Mail";
            _offlineDetailText.Text = $"Unable to connect to {service} servers.";
        }
        _offlineOverlay.Visibility = offline ? Visibility.Visible : Visibility.Collapsed;
    }

    public void PreviewErrorPage(string? customDetail = null)
    {
        if (_offlineDetailText is not null)
        {
            var service = _config.Kind == AppKind.Calendar ? "Calendar" : "Mail";
            _offlineDetailText.Text = string.IsNullOrWhiteSpace(customDetail)
                ? $"Unable to connect to {service} servers."
                : customDetail;
        }
        _offlineOverlay.Visibility = Visibility.Visible;
    }

    private static StackPanel BuildUpdatePillContent()
    {
        var icon = BrandAssets.CreateSvgIcon("update", Colors.White, 11);
        icon.VerticalAlignment = VerticalAlignment.Center;
        icon.Margin = new Thickness(0, 1, 0, 0);

        var label = new TextBlock
        {
            Text = "Update",
            FontSize = 11.5,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(Colors.White),
            VerticalAlignment = VerticalAlignment.Center,
        };

        var pillRow = new StackPanel
        {
            Orientation = Orientation.Horizontal,
            Spacing = 4,
            VerticalAlignment = VerticalAlignment.Center,
        };
        pillRow.Children.Add(icon);
        pillRow.Children.Add(label);
        return pillRow;
    }

    public void SetUpdatePillPreview(bool visible, string version = "1.1.0")
    {
        if (!visible)
        {
            _updatePill.Visibility = Visibility.Collapsed;
            return;
        }
        _updatePill.Content = BuildUpdatePillContent();
        ToolTipService.SetToolTip(_updatePill, $"Update available (v{version})");
        _updatePill.Visibility = Visibility.Visible;
    }

    public FrameworkElement CreateMenuPreviewElement()
    {
        var isDark = Application.Current.RequestedTheme == ApplicationTheme.Dark;
        var bg = isDark ? Color.FromArgb(255, 0x20, 0x21, 0x24) : Colors.White;
        var border = isDark ? Color.FromArgb(30, 255, 255, 255) : Color.FromArgb(24, 0, 0, 0);
        if (_menuFlyout?.Content is UIElement menuContent)
        {
            _menuFlyout.Content = null;
            return new Border
            {
                Background = new SolidColorBrush(bg),
                BorderBrush = new SolidColorBrush(border),
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(8),
                Padding = new Thickness(6),
                Child = menuContent,
            };
        }
        return new Border();
    }

    private void UpdateUnreadBadge()
    {
        if (_config.Kind != AppKind.Mail) return;
        var total = _accountsState.ShowUnreadBadge ? _accountsState.TotalUnreadCount : 0;
        var titleSuffix = total > 0 ? $" ({total})" : "";
        Title = $"{_config.Title}{titleSuffix}";

        var newOverlay = total > 0 ? ThemeAndBadgeHelper.CreateMailUnreadOverlayHIcon(total) : IntPtr.Zero;
        Win32InteropHelper.SetTaskbarOverlayIcon(_hwnd, newOverlay, total > 0 ? $"{total} unread" : null);
        if (_currentOverlayIcon != IntPtr.Zero)
        {
            ThemeAndBadgeHelper.DestroyIcon(_currentOverlayIcon);
        }
        _currentOverlayIcon = newOverlay;
    }

    private void SwitchAccount(string accountId)
    {
        if (_accountsState.ActiveAccountId == accountId) return;
        _accountsState.ActiveAccountId = accountId;
        AccountsStore.Save(_config, _accountsState);
        RefreshAccountSwitcher();
        _ = ActivateAccountWebViewAsync(accountId);
    }

    private void AddNewAccount()
    {
        _accountsState.AddAccount();
        AccountsStore.Save(_config, _accountsState);
        RefreshAccountSwitcher();
        _ = ActivateAccountWebViewAsync(_accountsState.ActiveAccountId);
    }

    private void HandleActivation(string[] args)
    {
        FocusMainWindow();

        var url = ProtocolHandler.ResolveActivationUrl(args, _config.Kind);
        if (!string.IsNullOrWhiteSpace(url) && ActiveWebView is { } activeWv)
        {
            activeWv.Source = new Uri(url);
        }
    }
}
