using System;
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

public sealed class WelcomeWindow : Window
{
    public const int WindowWidthDip = 520;
    public const int WindowHeightDip = 650;

    private bool _accepted;
    private bool _decisionInvoked;

    public WelcomeWindow(
        DesktopAppConfig config,
        bool isRevisit = false,
        Action? onClosed = null,
        Action? onAccepted = null,
        Action? onDeclined = null,
        IntPtr ownerHwnd = default)
    {
        Title = $"Welcome to {config.Title}";
        ExtendsContentIntoTitleBar = true;

        var isDark = Application.Current.RequestedTheme == ApplicationTheme.Dark;
        var bgPage = isDark ? Color.FromArgb(255, 0x20, 0x20, 0x20) : Color.FromArgb(255, 0xF9, 0xF9, 0xF9);
        var bgCard = isDark ? Color.FromArgb(255, 0x2B, 0x2B, 0x2B) : Colors.White;
        var bgTermsBox = isDark ? Color.FromArgb(255, 0x1A, 0x1A, 0x1A) : Color.FromArgb(255, 0xF5, 0xF5, 0xF5);
        var borderCard = isDark ? Color.FromArgb(22, 255, 255, 255) : Color.FromArgb(20, 0, 0, 0);
        var borderCardHover = isDark ? Color.FromArgb(48, 255, 255, 255) : Color.FromArgb(48, 0, 0, 0);
        var bgIconBox = isDark ? Color.FromArgb(255, 0x37, 0x39, 0x3B) : Color.FromArgb(255, 0xF3, 0xF3, 0xF3);
        var fgPrimary = isDark ? Color.FromArgb(255, 0xF1, 0xF5, 0xF9) : Color.FromArgb(255, 0x0F, 0x17, 0x2A);
        var fgMuted = isDark ? Color.FromArgb(255, 0x94, 0xA3, 0xB8) : Color.FromArgb(255, 0x64, 0x74, 0x8B);
        var fgIcon = isDark ? Color.FromArgb(255, 0xCB, 0xD5, 0xE1) : Color.FromArgb(255, 0x47, 0x55, 0x69);

        var hwnd = WindowNative.GetWindowHandle(this);
        var appWindow = AppWindow.GetFromWindowId(Win32Interop.GetWindowIdFromWindow(hwnd));
        appWindow.SetIcon(BrandAssets.EnsureAppIcoPath(config));
        appWindow.Resize(Win32InteropHelper.ScaleDipSize(hwnd, WindowWidthDip, WindowHeightDip));
        Win32InteropHelper.CenterOverOwner(appWindow, ownerHwnd);
        if (appWindow.Presenter is OverlappedPresenter presenter)
        {
            presenter.IsResizable = false;
            presenter.IsMaximizable = false;
            presenter.IsMinimizable = false;
            presenter.SetBorderAndTitleBar(true, false);
        }

        var isCalendar = config.Kind == AppKind.Calendar;
        var btnAccent = isCalendar ? Color.FromArgb(255, 0x16, 0xA3, 0x4A) : Color.FromArgb(255, 0xEA, 0x58, 0x0C);
        var btnHover = isCalendar ? Color.FromArgb(255, 0x15, 0x80, 0x3D) : Color.FromArgb(255, 0xC2, 0x41, 0x0C);
        var btnPressed = isCalendar ? Color.FromArgb(255, 0x14, 0x53, 0x2D) : Color.FromArgb(255, 0x9A, 0x34, 0x12);

        var badgeBg = isCalendar
            ? (isDark ? Color.FromArgb(38, 0x22, 0xC5, 0x5E) : Color.FromArgb(255, 0xF0, 0xFD, 0xF4))
            : (isDark ? Color.FromArgb(38, 0xF9, 0x73, 0x16) : Color.FromArgb(255, 0xFF, 0xF7, 0xED));
        var badgeBorder = isCalendar
            ? (isDark ? Color.FromArgb(76, 0x22, 0xC5, 0x5E) : Color.FromArgb(255, 0xBB, 0xF7, 0xD0))
            : (isDark ? Color.FromArgb(76, 0xF9, 0x73, 0x16) : Color.FromArgb(255, 0xFE, 0xD7, 0xAA));

        var outer = new Grid
        {
            Background = new SolidColorBrush(bgPage),
        };
        outer.RowDefinitions.Add(new RowDefinition { Height = new GridLength(20) });
        outer.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

        var dragBar = new Border { Background = new SolidColorBrush(Colors.Transparent) };
        Grid.SetRow(dragBar, 0);
        outer.Children.Add(dragBar);

        var root = new Grid
        {
            Padding = new Thickness(24, 0, 24, 20),
        };
        root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // Header
        root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // Cards
        root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) }); // Terms box
        root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // Footer

        var header = new StackPanel
        {
            HorizontalAlignment = HorizontalAlignment.Center,
            Spacing = 4,
            Margin = new Thickness(0, 0, 0, 10),
        };

        var iconBadge = new Border
        {
            Width = 44,
            Height = 44,
            CornerRadius = new CornerRadius(8),
            Background = new SolidColorBrush(badgeBg),
            BorderBrush = new SolidColorBrush(badgeBorder),
            BorderThickness = new Thickness(1),
            HorizontalAlignment = HorizontalAlignment.Center,
            Margin = new Thickness(0, 0, 0, 4),
            Child = BrandAssets.CreateBrandLogoImage(config, 32),
        };
        header.Children.Add(iconBadge);

        header.Children.Add(new TextBlock
        {
            Text = $"Welcome to {config.Title}",
            FontSize = 20,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(fgPrimary),
            HorizontalAlignment = HorizontalAlignment.Center,
        });

        var serviceName = isCalendar ? "Calendar" : "Mail";
        header.Children.Add(new TextBlock
        {
            Text = $"An independent, fast, and focused desktop experience for {serviceName}.",
            FontSize = 12.5,
            Foreground = new SolidColorBrush(fgMuted),
            HorizontalAlignment = HorizontalAlignment.Center,
            TextAlignment = TextAlignment.Center,
        });

        Grid.SetRow(header, 0);
        root.Children.Add(header);

        var cards = new StackPanel { Spacing = 5 };
        cards.Children.Add(CreateFeatureCard("window", "Independent Wrapper",
            $"{config.Title} is an unofficial desktop client created solely to provide a focused native window for {serviceName}.",
            bgCard, borderCard, borderCardHover, bgIconBox, fgIcon, fgPrimary, fgMuted));
        cards.Children.Add(CreateFeatureCard("shield", "Privacy-First (No Tracking & No Logging)",
            "Strictly zero telemetry. The wrapper does not collect analytics, track your activity, or record background diagnostic logs.",
            bgCard, borderCard, borderCardHover, bgIconBox, fgIcon, fgPrimary, fgMuted));
        cards.Children.Add(CreateFeatureCard("lock", "Zero Data Access",
            isCalendar
                ? "The wrapper never reads, inspects, intercepts, or alters your calendar events, agendas, or account credentials."
                : "The wrapper never reads, inspects, intercepts, or alters your emails, messages, contacts, or account credentials.",
            bgCard, borderCard, borderCardHover, bgIconBox, fgIcon, fgPrimary, fgMuted));
        cards.Children.Add(CreateFeatureCard("code", "100% Free & Open Source",
            "Built with WinUI 3 and Edge WebView2. The complete source code is transparent, publicly auditable, and freely available on GitHub.",
            bgCard, borderCard, borderCardHover, bgIconBox, fgIcon, fgPrimary, fgMuted));

        Grid.SetRow(cards, 1);
        root.Children.Add(cards);

        var termsSection = new Grid
        {
            Margin = new Thickness(0, 10, 0, 0),
            RowSpacing = 4,
        };
        termsSection.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        termsSection.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

        var termsHeader = new TextBlock
        {
            Text = LegalTerms.Title,
            FontSize = 11.5,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(fgPrimary),
        };
        Grid.SetRow(termsHeader, 0);
        termsSection.Children.Add(termsHeader);

        var termsScroll = new ScrollViewer
        {
            VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled,
            Padding = new Thickness(10, 8, 12, 8),
            Content = new TextBlock
            {
                Text = LegalTerms.LicenseAndDisclaimerText,
                FontSize = 10.5,
                LineHeight = 15,
                Foreground = new SolidColorBrush(fgMuted),
                TextWrapping = TextWrapping.Wrap,
                IsTextSelectionEnabled = true,
            },
        };

        var termsBorder = new Border
        {
            CornerRadius = new CornerRadius(6),
            Background = new SolidColorBrush(bgTermsBox),
            BorderBrush = new SolidColorBrush(borderCard),
            BorderThickness = new Thickness(1),
            Child = termsScroll,
        };
        Grid.SetRow(termsBorder, 1);
        termsSection.Children.Add(termsBorder);

        Grid.SetRow(termsSection, 2);
        root.Children.Add(termsSection);

        void AcceptAndClose()
        {
            _accepted = true;
            config.MarkTermsAccepted();
            Close();
        }

        var footer = new Grid
        {
            Margin = new Thickness(0, 12, 0, 0),
        };
        footer.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        footer.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        footer.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        if (!isRevisit)
        {
            var declineBtn = FluentStyles.CreateStandardButton("Decline & Exit", isDark, fgMuted, minWidth: 120);
            declineBtn.Height = 36;
            declineBtn.CornerRadius = new CornerRadius(6);
            declineBtn.Click += (_, _) => Close();
            Grid.SetColumn(declineBtn, 0);
            footer.Children.Add(declineBtn);
        }

        var acceptBtn = FluentStyles.CreateAccentButton(
            isRevisit ? "Got It" : "Accept & Continue",
            btnAccent,
            btnHover,
            btnPressed,
            height: 36,
            cornerRadius: 6);
        acceptBtn.MinWidth = isRevisit ? 140 : 156;
        acceptBtn.HorizontalAlignment = HorizontalAlignment.Right;
        acceptBtn.Click += (_, _) =>
        {
            if (isRevisit)
            {
                Close();
            }
            else
            {
                AcceptAndClose();
            }
        };
        Grid.SetColumn(acceptBtn, 2);
        footer.Children.Add(acceptBtn);

        Grid.SetRow(footer, 3);
        root.Children.Add(footer);

        Grid.SetRow(root, 1);
        outer.Children.Add(root);

        outer.Loaded += (_, _) => FluentStyles.PlayEntranceTransition(root, 10);
        outer.KeyDown += (_, e) =>
        {
            if (e.Key == VirtualKey.Escape)
            {
                Close();
            }
        };

        Content = outer;
        SetTitleBar(dragBar);

        Closed += (_, _) =>
        {
            onClosed?.Invoke();
            if (!isRevisit && !_decisionInvoked)
            {
                _decisionInvoked = true;
                if (_accepted)
                {
                    onAccepted?.Invoke();
                }
                else
                {
                    onDeclined?.Invoke();
                }
            }
        };
    }

    private static Border CreateFeatureCard(
        string iconName,
        string title,
        string description,
        Color bgCard,
        Color borderCard,
        Color borderCardHover,
        Color bgIconBox,
        Color fgIcon,
        Color fgPrimary,
        Color fgMuted)
    {
        var row = new Grid { ColumnSpacing = 10 };
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

        var iconBox = new Border
        {
            Width = 28,
            Height = 28,
            CornerRadius = new CornerRadius(4),
            Background = new SolidColorBrush(bgIconBox),
            BorderBrush = new SolidColorBrush(borderCard),
            BorderThickness = new Thickness(1),
            VerticalAlignment = VerticalAlignment.Top,
            Margin = new Thickness(0, 1, 0, 0),
            Child = BrandAssets.CreateSvgIcon(iconName, fgIcon, 15),
        };
        Grid.SetColumn(iconBox, 0);
        row.Children.Add(iconBox);

        var textStack = new StackPanel { Spacing = 2, VerticalAlignment = VerticalAlignment.Center };
        textStack.Children.Add(new TextBlock
        {
            Text = title,
            FontSize = 12.5,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(fgPrimary),
        });
        textStack.Children.Add(new TextBlock
        {
            Text = description,
            FontSize = 11.5,
            Foreground = new SolidColorBrush(fgMuted),
            TextWrapping = TextWrapping.Wrap,
            LineHeight = 16,
        });
        Grid.SetColumn(textStack, 1);
        row.Children.Add(textStack);

        var borderBrush = new SolidColorBrush(borderCard);
        var card = new Border
        {
            CornerRadius = new CornerRadius(6),
            Padding = new Thickness(14, 10, 14, 10),
            Background = new SolidColorBrush(bgCard),
            BorderBrush = borderBrush,
            BorderThickness = new Thickness(1),
            Child = row,
        };
        card.PointerEntered += (_, _) => borderBrush.Color = borderCardHover;
        card.PointerExited += (_, _) => borderBrush.Color = borderCard;
        return card;
    }
}
