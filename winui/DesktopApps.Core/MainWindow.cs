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
using Microsoft.UI.Xaml.Media.Animation;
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
        BackgroundSizing = BackgroundSizing.InnerBorderEdge,
        HorizontalContentAlignment = HorizontalAlignment.Center,
        VerticalContentAlignment = VerticalAlignment.Center,
        Margin = new Thickness(0, 0, 6, 0),
        VerticalAlignment = VerticalAlignment.Center,
    };
    private readonly Button _addAccountButton;
    private readonly TitleBarAccountStack _avatarStack = new();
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
    private readonly SolidColorBrush _titleBarBgBrush = new(Colors.White);
    private readonly Grid _titleBarEffectsHost = new() { IsHitTestVisible = false };
    private readonly Rectangle _titleBarShimmerBand = new()
    {
        Width = 4200,
        HorizontalAlignment = HorizontalAlignment.Left,
        VerticalAlignment = VerticalAlignment.Stretch,
        Visibility = Visibility.Collapsed,
        IsHitTestVisible = false,
    };
    private readonly TranslateTransform _shimmerTransform = new();
    private Storyboard? _shimmerStoryboard;
    private Storyboard? _splashStoryboard;
    private readonly Dictionary<string, Color> _accountTitleBarColors = new();
    private CancellationTokenSource? _mailTitleBarSampleCts;
    private bool _pendingNewEventDialog;
    private Win32InteropHelper.SubclassProc? _subclassProc;
    private Microsoft.UI.Dispatching.DispatcherQueueTimer? _midnightTimer;
    private int _lastCalendarDay = DateTime.Now.Day;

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
        ApplyTitleBarColors(GetDefaultTitleBarColor());
        ConfigureIcons();
        ConfigureMenu();
        RefreshAccountSwitcher();
        if (string.IsNullOrWhiteSpace(DesktopAppConfig.DataDirectoryOverride))
        {
            foreach (var acc in _accountsState.Accounts)
            {
                if (!string.IsNullOrWhiteSpace(acc.AvatarUrl)
                    && !File.Exists(TitleBarAccountStack.GetCachedAvatarPath(_config, acc.Id)))
                {
                    var captured = acc;
                    _ = Task.Run(async () =>
                    {
                        if (await TitleBarAccountStack.EnsureAvatarCachedAsync(_config, captured))
                        {
                            DispatcherQueue.TryEnqueue(() => RefreshAccountSwitcher(forceRebuild: true));
                        }
                    });
                }
            }
        }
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
            _mailTitleBarSampleCts?.Cancel();
            _mailTitleBarSampleCts?.Dispose();
            _mailTitleBarSampleCts = null;
            _shimmerStoryboard?.Stop();
            _shimmerStoryboard = null;
            _splashStoryboard?.Stop();
            _splashStoryboard = null;
            UnregisterGlobalHotkeys();
            _welcomeWindow?.Close();
            _settingsWindow?.Close();
            foreach (var wv in _accountWebViews.Values)
            {
                try { wv.Close(); } catch { }
            }
            _accountWebViews.Clear();
            try { _subviewWebView.Close(); } catch { }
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
            Win32InteropHelper.ReleaseTaskbarList();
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
            if (config.Kind == AppKind.Calendar && ProtocolHandler.IsNewEventRequest(initialArgs))
            {
                _pendingNewEventDialog = true;
            }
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

        ConfigureTitleBarEffects();
        Grid.SetColumnSpan(_titleBarEffectsHost, 7);
        _titleBarGrid.Children.Add(_titleBarEffectsHost);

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

        _titleBarGrid.Background = _titleBarBgBrush;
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

        var accentHover = isCalendar ? Color.FromArgb(255, 0x15, 0x80, 0x3D) : Color.FromArgb(255, 0xC2, 0x41, 0x0C);
        var accentPressed = isCalendar ? Color.FromArgb(255, 0x14, 0x53, 0x2D) : Color.FromArgb(255, 0x9A, 0x34, 0x12);
        var retryBtn = FluentStyles.CreateIconTextButton("reload", "Retry Connection", accent, accentHover, accentPressed, iconSize: 13, height: 36, cornerRadius: 6);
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

    public static double ComputeTitleBarHeightDip(int titleBarHeightPx, double rasterizationScale)
    {
        if (rasterizationScale <= 0) rasterizationScale = 1.0;
        // Native Windows 11 caption buttons paint 1 physical pixel shorter than AppWindowTitleBar.Height;
        // subtracting 1 physical pixel keeps Row 0 / WebView2 flush with the bottom of the X button.
        return Math.Max(28.0, (titleBarHeightPx - 1.0) / rasterizationScale);
    }

    private void UpdateCaptionButtonsInset()
    {
        if (_appWindow is null || _rootGrid.XamlRoot is null) return;
        var scale = _rootGrid.XamlRoot.RasterizationScale;
        if (scale <= 0) scale = 1.0;
        var rightInsetDip = _appWindow.TitleBar.RightInset / scale;
        _captionSpacerCol.Width = new GridLength(rightInsetDip > 40 ? rightInsetDip : 138);

        var titleHeightDip = ComputeTitleBarHeightDip(_appWindow.TitleBar.Height, scale);
        if (titleHeightDip >= 28 && titleHeightDip <= 44 && _rootGrid.RowDefinitions.Count > 0)
        {
            _rootGrid.RowDefinitions[0].Height = new GridLength(titleHeightDip);
            _titleBarGrid.Height = titleHeightDip;
        }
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
                        wv.Source = new Uri(ProtocolHandler.MailComposeTargetUrl(curUrl));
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

    private void RefreshAccountSwitcher(bool forceRebuild = false)
    {
        _avatarStack.Refresh(
            _config,
            _accountsState,
            _currentTitleBarFg == Colors.White,
            SwitchAccount,
            forceRebuild);
    }

    private void SetZoom(double factor)
    {
        _zoomFactor = Math.Clamp(Math.Round(factor, 2), 0.5, 2.5);
        if (_zoomResetButton is not null)
        {
            _zoomResetButton.Content = $"{Math.Round(_zoomFactor * 100)}%";
        }
        ApplyZoomToAllWebViews();
    }

    private void ApplyZoomToAllWebViews()
    {
        foreach (var wv in _accountWebViews.Values)
        {
            ApplyZoomToWebView(wv);
        }
        ApplyZoomToWebView(_subviewWebView);
    }

    private void ApplyZoomToWebView(WebView2 wv)
    {
        if (wv.CoreWebView2 is { } core)
        {
            ApplyZoomToCore(core);
        }
    }

    private void ApplyZoomToCore(CoreWebView2 core)
    {
        if (NavigationPolicy.IsAuthFlow(core.Source)) return;
        var zoomStr = _zoomFactor.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture);
        _ = core.ExecuteScriptAsync($"if(document.documentElement) document.documentElement.style.zoom = '{zoomStr}';");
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

        if (_accountWebViews.TryGetValue(accountId, out var existingWv))
        {
            ApplyZoomToWebView(existingWv);
            return;
        }

        if (_config.Kind == AppKind.Mail && accountId == _accountsState.ActiveAccountId && !_accountTitleBarColors.ContainsKey(accountId))
        {
            SetTitleBarLoading(true);
        }

        var account = _accountsState.Accounts.Find(a => a.Id == accountId) ?? _accountsState.ActiveAccount;
        var profileDir = _accountsState.GetProfileDirectory(_config, account);
        Directory.CreateDirectory(profileDir);

        var webView = new WebView2();
        _accountWebViews[accountId] = webView;
        _webViewHost.Children.Add(webView);

        var env = await CoreWebView2Environment.CreateWithOptionsAsync(null, profileDir, null);
        await webView.EnsureCoreWebView2Async(env);
        if (!_accountWebViews.ContainsKey(accountId)) return;
        ConfigureCoreWebView(webView.CoreWebView2, accountId, isSubview: false);
        ApplyZoomToWebView(webView);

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
                ApplyZoomToWebView(_subviewWebView);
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
            }),
            onRemoveAccount: RemoveAccount);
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
                    _mailTitleBarSampleCts?.Cancel();
                    SetTitleBarLoading(false);
                    StopSplashWave();
                    ApplyTitleBarColors(GetDefaultTitleBarColor(), animate: false);
                }
            }
            else if (args.IsSuccess)
            {
                _offlineOverlay.Visibility = Visibility.Collapsed;
                if (_config.Kind == AppKind.Mail && NavigationPolicy.ClassifyUrl(core.Source, _config.Kind) != UrlCategory.InApp)
                {
                    _mailTitleBarSampleCts?.Cancel();
                    SetTitleBarLoading(false);
                    StopSplashWave();
                    ApplyTitleBarColors(GetDefaultTitleBarColor(), animate: false);
                }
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
            else if (type == "mail_ready" && accountId == _accountsState.ActiveAccountId)
            {
                if (_config.Kind == AppKind.Mail)
                {
                    ScheduleMailTitleBarSample(accountId);
                }
                else if (_config.Kind == AppKind.Calendar && _pendingNewEventDialog)
                {
                    _pendingNewEventDialog = false;
                    _ = TriggerCalendarNewEventDialogAfterLoadAsync();
                }
            }
            else if (type == "theme_changed" && accountId == _accountsState.ActiveAccountId && root.TryGetProperty("payload", out var themePayload))
            {
                if (_config.Kind == AppKind.Mail)
                {
                    ScheduleMailTitleBarSample(accountId);
                }
                else if (_config.Kind == AppKind.Calendar)
                {
                    var bgStr = themePayload.TryGetProperty("backgroundColor", out var b) ? b.GetString() : null;
                    if (TryParseCssRgb(bgStr, out var bgColor))
                    {
                        var lum = (0.299 * bgColor.R + 0.587 * bgColor.G + 0.114 * bgColor.B) / 255.0;
                        var fixedCalBg = lum < 0.55
                            ? Color.FromArgb(255, 0x1F, 0x1F, 0x1F)
                            : Color.FromArgb(255, 0xF8, 0xFA, 0xFD);
                        ApplyTitleBarColors(fixedCalBg, animate: true);
                    }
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
                            DispatcherQueue.TryEnqueue(() => RefreshAccountSwitcher(forceRebuild: true));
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

    private void ConfigureTitleBarEffects()
    {
        var gradient = new LinearGradientBrush
        {
            MappingMode = BrushMappingMode.RelativeToBoundingBox,
            SpreadMethod = GradientSpreadMethod.Pad,
            StartPoint = new Windows.Foundation.Point(0, 0),
            EndPoint = new Windows.Foundation.Point(1, 0),
        };
        for (var k = 0; k < 3; k++)
        {
            var b = k / 3.0;
            gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(14, 0xEA, 0x58, 0x0C), Offset = b + 0.0 / 3.0 });
            gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(32, 0xF9, 0x73, 0x16), Offset = b + 0.2 / 3.0 });
            gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(28, 0xEC, 0x48, 0x99), Offset = b + 0.4 / 3.0 });
            gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(34, 0x63, 0x66, 0xF1), Offset = b + 0.6 / 3.0 });
            gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(28, 0x0E, 0xA5, 0xE9), Offset = b + 0.8 / 3.0 });
        }
        gradient.GradientStops.Add(new GradientStop { Color = Color.FromArgb(14, 0xEA, 0x58, 0x0C), Offset = 1.0 });

        _titleBarShimmerBand.Fill = gradient;
        _titleBarShimmerBand.RenderTransform = _shimmerTransform;
        _titleBarEffectsHost.Children.Add(_titleBarShimmerBand);
        _titleBarGrid.SizeChanged += (_, e) =>
        {
            _titleBarEffectsHost.Clip = new RectangleGeometry
            {
                Rect = new Windows.Foundation.Rect(0, 0, e.NewSize.Width, e.NewSize.Height)
            };
        };
    }

    private void SetTitleBarLoading(bool loading)
    {
        if (_config.Kind != AppKind.Mail || !string.IsNullOrWhiteSpace(DesktopAppConfig.DataDirectoryOverride))
        {
            _titleBarShimmerBand.Visibility = Visibility.Collapsed;
            return;
        }

        if (loading)
        {
            if (_titleBarShimmerBand.Visibility == Visibility.Visible && _shimmerStoryboard is not null)
            {
                return;
            }
            _titleBarShimmerBand.Visibility = Visibility.Visible;
            _shimmerStoryboard?.Stop();
            var anim = new DoubleAnimation
            {
                From = 0,
                To = -1400,
                Duration = new Duration(TimeSpan.FromMilliseconds(2200)),
                AutoReverse = true,
                EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut },
                RepeatBehavior = RepeatBehavior.Forever,
            };
            var sb = new Storyboard();
            Storyboard.SetTarget(anim, _shimmerTransform);
            Storyboard.SetTargetProperty(anim, "X");
            sb.Children.Add(anim);
            _shimmerStoryboard = sb;
            sb.Begin();
        }
        else
        {
            _shimmerStoryboard?.Stop();
            _shimmerStoryboard = null;
            _titleBarShimmerBand.Visibility = Visibility.Collapsed;
            _shimmerTransform.X = 0;
        }
    }

    private void StopSplashWave()
    {
        _splashStoryboard?.Stop();
        _splashStoryboard = null;
        for (var i = _titleBarEffectsHost.Children.Count - 1; i >= 0; i--)
        {
            if (_titleBarEffectsHost.Children[i] is Ellipse)
            {
                _titleBarEffectsHost.Children.RemoveAt(i);
            }
        }
    }

    private void PlayTitleBarSplashWave(Color targetColor)
    {
        if (!string.IsNullOrWhiteSpace(DesktopAppConfig.DataDirectoryOverride) || _titleBarGrid.ActualWidth <= 0)
        {
            SetTitleBarLoading(false);
            ApplyTitleBarColors(targetColor, animate: false);
            return;
        }

        StopSplashWave();
        UpdateTitleBarForeground(targetColor);

        const double dotSize = 18.0;
        var maxScale = Math.Max(40.0, (_titleBarGrid.ActualWidth / dotSize) * 1.15);

        var fillScale = new ScaleTransform { ScaleX = 0, ScaleY = 0 };
        var fillEllipse = new Ellipse
        {
            Width = dotSize,
            Height = dotSize,
            Fill = new SolidColorBrush(targetColor),
            HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center,
            RenderTransformOrigin = new Windows.Foundation.Point(0.5, 0.5),
            RenderTransform = fillScale,
            IsHitTestVisible = false,
        };

        var waveScale = new ScaleTransform { ScaleX = 0, ScaleY = 0 };
        var waveRing = new Ellipse
        {
            Width = dotSize,
            Height = dotSize,
            Stroke = new SolidColorBrush(Color.FromArgb(128, 255, 255, 255)),
            StrokeThickness = 1.5,
            Opacity = 0.85,
            HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center,
            RenderTransformOrigin = new Windows.Foundation.Point(0.5, 0.5),
            RenderTransform = waveScale,
            IsHitTestVisible = false,
        };

        _titleBarEffectsHost.Children.Add(fillEllipse);
        _titleBarEffectsHost.Children.Add(waveRing);

        var sb = new Storyboard();
        var easeFill = new CubicEase { EasingMode = EasingMode.EaseOut };
        var easeWave = new CubicEase { EasingMode = EasingMode.EaseOut };

        var fillX = new DoubleAnimation { From = 0, To = maxScale, Duration = new Duration(TimeSpan.FromMilliseconds(750)), EasingFunction = easeFill };
        var fillY = new DoubleAnimation { From = 0, To = maxScale, Duration = new Duration(TimeSpan.FromMilliseconds(750)), EasingFunction = easeFill };
        var waveX = new DoubleAnimation { From = 0, To = maxScale, Duration = new Duration(TimeSpan.FromMilliseconds(900)), EasingFunction = easeWave };
        var waveY = new DoubleAnimation { From = 0, To = maxScale, Duration = new Duration(TimeSpan.FromMilliseconds(900)), EasingFunction = easeWave };
        var waveOp = new DoubleAnimation { From = 0.85, To = 0.0, Duration = new Duration(TimeSpan.FromMilliseconds(900)), EasingFunction = easeWave };

        Storyboard.SetTarget(fillX, fillScale);
        Storyboard.SetTargetProperty(fillX, "ScaleX");
        Storyboard.SetTarget(fillY, fillScale);
        Storyboard.SetTargetProperty(fillY, "ScaleY");
        Storyboard.SetTarget(waveX, waveScale);
        Storyboard.SetTargetProperty(waveX, "ScaleX");
        Storyboard.SetTarget(waveY, waveScale);
        Storyboard.SetTargetProperty(waveY, "ScaleY");
        Storyboard.SetTarget(waveOp, waveRing);
        Storyboard.SetTargetProperty(waveOp, "Opacity");

        sb.Children.Add(fillX);
        sb.Children.Add(fillY);
        sb.Children.Add(waveX);
        sb.Children.Add(waveY);
        sb.Children.Add(waveOp);

        sb.Completed += (_, _) =>
        {
            if (_splashStoryboard != sb) return;
            _splashStoryboard = null;
            SetTitleBarLoading(false);
            ApplyTitleBarColors(targetColor, animate: false);
            _titleBarEffectsHost.Children.Remove(fillEllipse);
            _titleBarEffectsHost.Children.Remove(waveRing);
        };

        _splashStoryboard = sb;
        sb.Begin();
    }

    private Color GetDefaultTitleBarColor()
    {
        var isDark = Application.Current.RequestedTheme == ApplicationTheme.Dark;
        return _config.Kind == AppKind.Calendar
            ? (isDark ? Color.FromArgb(255, 0x1F, 0x1F, 0x1F) : Color.FromArgb(255, 0xF8, 0xFA, 0xFD))
            : (isDark ? Color.FromArgb(255, 0x1F, 0x1F, 0x1F) : Colors.White);
    }

    private void ScheduleMailTitleBarSample(string accountId)
    {
        if (_config.Kind != AppKind.Mail || accountId != _accountsState.ActiveAccountId) return;
        _mailTitleBarSampleCts?.Cancel();
        _mailTitleBarSampleCts?.Dispose();
        var cts = new CancellationTokenSource();
        _mailTitleBarSampleCts = cts;
        _ = SampleAndApplyMailTitleBarAsync(accountId, cts.Token);
    }

    private async Task SampleAndApplyMailTitleBarAsync(string accountId, CancellationToken ct)
    {
        try
        {
            await Task.Delay(450, ct);
            if (ct.IsCancellationRequested || accountId != _accountsState.ActiveAccountId) return;
            if (_offlineOverlay.Visibility == Visibility.Visible) return;
            if (!_accountWebViews.TryGetValue(accountId, out var wv) || wv.CoreWebView2 is not { } core) return;

            if (NavigationPolicy.ClassifyUrl(core.Source, _config.Kind) != UrlCategory.InApp) return;

            using var stream = new Windows.Storage.Streams.InMemoryRandomAccessStream();
            await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
            if (ct.IsCancellationRequested || accountId != _accountsState.ActiveAccountId) return;

            using var netStream = stream.AsStreamForRead();
            var sampled = ThemeAndBadgeHelper.SampleTopLineAverageColor(netStream);
            if (sampled is { } color)
            {
                _accountTitleBarColors[accountId] = color;
                PlayTitleBarSplashWave(color);
            }
            else
            {
                SetTitleBarLoading(false);
            }
        }
        catch (OperationCanceledException)
        {
        }
        catch
        {
            // Ignore transient capture errors
        }
    }

    private void ApplyTitleBarColors(Color bgColor, bool animate = false)
    {
        if (animate)
        {
            FluentStyles.AnimateBrushColor(_titleBarBgBrush, bgColor);
        }
        else
        {
            _titleBarBgBrush.Color = bgColor;
        }

        UpdateTitleBarForeground(bgColor);
    }

    private void UpdateTitleBarForeground(Color bgColor)
    {
        var luminance = (0.299 * bgColor.R + 0.587 * bgColor.G + 0.114 * bgColor.B) / 255.0;
        var fg = luminance < 0.55 ? Colors.White : Color.FromArgb(255, 0x1F, 0x1F, 0x1F);
        var fgChanged = _currentTitleBarFg != fg;
        _currentTitleBarFg = fg;
        if (fgChanged)
        {
            RefreshAccountSwitcher();
        }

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

        var label = FluentStyles.CreateButtonLabel("Update", bottomOffset: 1.0);
        label.FontSize = 11.5;
        label.FontWeight = FontWeights.SemiBold;
        label.Foreground = new SolidColorBrush(Colors.White);

        var pillRow = new StackPanel
        {
            Orientation = Orientation.Horizontal,
            Spacing = 4,
            VerticalAlignment = VerticalAlignment.Center,
            HorizontalAlignment = HorizontalAlignment.Center,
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

    public void SetAccountsPreview(AccountsState state)
    {
        _avatarStack.Refresh(
            _config,
            state,
            _currentTitleBarFg == Colors.White,
            SwitchAccount,
            forceRebuild: true);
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

        var dpi = ThemeAndBadgeHelper.GetWindowDpi(_hwnd);
        var newOverlay = total > 0 ? ThemeAndBadgeHelper.CreateMailUnreadOverlayHIcon(total, dpi) : IntPtr.Zero;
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
        ApplyActiveAccountVisuals(accountId);
        _ = ActivateAccountWebViewAsync(accountId);
    }

    private void RemoveAccount(string accountId)
    {
        var removedAccount = _accountsState.Accounts.Find(a => a.Id == accountId);
        if (!_accountsState.RemoveAccount(accountId, out var wasActive)) return;
        AccountsStore.Save(_config, _accountsState);

        _accountTitleBarColors.Remove(accountId);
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
        _ = CleanupRemovedAccountFilesAsync(avatarPath, profileDir);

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

    public static async Task CleanupRemovedAccountFilesAsync(string? avatarPath, string? profileDir, int maxAttempts = 6, int delayMs = 300)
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
        if (_config.Kind != AppKind.Mail) return;

        _mailTitleBarSampleCts?.Cancel();
        StopSplashWave();
        var isAuth = _accountWebViews.TryGetValue(accountId, out var targetWv)
            && targetWv.CoreWebView2 is { } targetCore
            && NavigationPolicy.ClassifyUrl(targetCore.Source, _config.Kind) == UrlCategory.Auth;
        if (!isAuth && _accountTitleBarColors.TryGetValue(accountId, out var cachedColor))
        {
            SetTitleBarLoading(false);
            ApplyTitleBarColors(cachedColor, animate: false);
        }
        else
        {
            ApplyTitleBarColors(GetDefaultTitleBarColor(), animate: false);
            SetTitleBarLoading(!isAuth && !_accountWebViews.ContainsKey(accountId));
        }
    }

    private void AddNewAccount()
    {
        _accountsState.AddAccount();
        AccountsStore.Save(_config, _accountsState);
        RefreshAccountSwitcher();
        if (_config.Kind == AppKind.Mail)
        {
            _mailTitleBarSampleCts?.Cancel();
            StopSplashWave();
            SetTitleBarLoading(false);
            ApplyTitleBarColors(GetDefaultTitleBarColor(), animate: false);
        }
        _ = ActivateAccountWebViewAsync(_accountsState.ActiveAccountId);
    }

    private async Task TriggerCalendarNewEventDialogAfterLoadAsync()
    {
        await Task.Delay(250);
        await TriggerCalendarNewEventDialogAsync();
    }

    private async Task TriggerCalendarNewEventDialogAsync()
    {
        if (_config.Kind != AppKind.Calendar) return;
        if (ActiveWebView is not { } activeWv || activeWv.CoreWebView2 is not { } core
            || NavigationPolicy.ClassifyUrl(core.Source, AppKind.Calendar) != UrlCategory.InApp)
        {
            _pendingNewEventDialog = true;
            return;
        }

        if (ProtocolHandler.NeedsCalendarGridRedirectForNewEvent(core.Source))
        {
            _pendingNewEventDialog = true;
            core.Navigate(HotkeyParser.CalendarViewTargetUrl(core.Source, tasksView: false) ?? _config.InitialUrl);
            return;
        }

        activeWv.Focus(FocusState.Programmatic);
        await Task.Delay(60);

        try
        {
            await core.ExecuteScriptAsync(ContentScriptLoader.BuildCalendarNewEventScript());
        }
        catch
        {
            // Ignore transient script errors
        }
    }

    private void HandleActivation(string[] args)
    {
        FocusMainWindow();

        if (_config.Kind == AppKind.Calendar && ProtocolHandler.IsNewEventRequest(args))
        {
            _ = TriggerCalendarNewEventDialogAsync();
            return;
        }

        var url = ProtocolHandler.ResolveActivationUrl(args, _config.Kind, ActiveWebView?.Source?.AbsoluteUri);
        if (!string.IsNullOrWhiteSpace(url) && ActiveWebView is { } activeWv)
        {
            activeWv.Source = new Uri(url);
        }
    }
}
