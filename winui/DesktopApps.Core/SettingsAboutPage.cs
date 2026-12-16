using System;
using System.Threading.Tasks;
using Microsoft.UI;
using Microsoft.UI.Text;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Windows.UI;

namespace DesktopApps.Core;

internal static class SettingsAboutPage
{
    public static StackPanel Build(
        SettingsPageChrome chrome,
        DesktopAppConfig config,
        Action onOpenWelcome,
        Action<string?>? onPreviewErrorPage,
        Action? onClearErrorPage)
    {
        var isCalendar = config.Kind == AppKind.Calendar;
        var service = isCalendar ? "Google Calendar" : "Gmail";
        var page = chrome.CreatePageStack($"An independent, unofficial wrapper for {service}.");
        var version = DesktopAppConfig.GetVersionString();

        var verLeft = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8, VerticalAlignment = VerticalAlignment.Center };
        verLeft.Children.Add(new TextBlock { Text = "Build Version", FontSize = 14, Foreground = new SolidColorBrush(chrome.FgSecondary) });
        verLeft.Children.Add(new TextBlock { Text = version, FontSize = 14, FontWeight = FontWeights.SemiBold, Foreground = new SolidColorBrush(chrome.FgPrimary) });

        var updateBtn = FluentStyles.CreateStandardButton("Check for Updates", chrome.IsDark, chrome.FgPrimary);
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
            FluentStyles.SetButtonText(updateBtn, "Checking for updates...");
            var res = await UpdateChecker.CheckForUpdatesAsync(config, version, stageInstaller: true);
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
                    FluentStyles.SetButtonText(updateBtn, $"Restart to update (v{res.LatestVersion})");
                }
                else
                {
                    releaseUrl = res.ReleaseUrl ?? "https://github.com/developer88/desktop-mail-and-calendar/releases/latest";
                    FluentStyles.SetButtonText(updateBtn, $"Download v{res.LatestVersion} ↗");
                }
                return;
            }

            FluentStyles.SetButtonText(updateBtn, $"You are on the latest version (v{version})");
            await Task.Delay(3200);
            updateBtn.IsEnabled = true;
            FluentStyles.SetButtonText(updateBtn, "Check for Updates");
        };

        var verGrid = new Grid();
        verGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        verGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        Grid.SetColumn(verLeft, 0);
        Grid.SetColumn(updateBtn, 1);
        verGrid.Children.Add(verLeft);
        verGrid.Children.Add(updateBtn);
        page.Children.Add(chrome.WrapInCardBorder(verGrid));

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
        var kofiLabel = FluentStyles.CreateButtonLabel("Buy me a coffee");
        kofiLabel.FontSize = 13.5;
        kofiLabel.FontWeight = FontWeights.SemiBold;
        kofiLabel.Foreground = new SolidColorBrush(Colors.White);
        kofiContent.Children.Add(kofiLabel);

        var kofiBtn = FluentStyles.CreateAccentButton(
            kofiContent,
            accent: Color.FromArgb(255, 0x9A, 0x74, 0xF7),
            accentHover: Color.FromArgb(255, 0x8B, 0x5C, 0xF6),
            accentPressed: Color.FromArgb(255, 0x7C, 0x3A, 0xED),
            height: 36,
            cornerRadius: 18);
        kofiBtn.MinWidth = 0;
        kofiBtn.MinHeight = 0;
        kofiBtn.Padding = new Thickness(15, 0, 17, 0);
        kofiBtn.VerticalAlignment = VerticalAlignment.Center;
        kofiBtn.Click += (_, _) => AutostartAndAssociationHelper.OpenExternalUrl("https://ko-fi.com/O5K12AQJGT");
        ToolTipService.SetToolTip(kofiBtn, "Buy Me a Coffee at ko-fi.com");

        var supportText = new StackPanel { Spacing = 3, VerticalAlignment = VerticalAlignment.Center };
        supportText.Children.Add(new TextBlock { Text = "Support Development", FontSize = 14, FontWeight = FontWeights.Medium, Foreground = new SolidColorBrush(chrome.FgPrimary) });
        supportText.Children.Add(new TextBlock { Text = "Free and open source. Contributions help keep updates coming.", FontSize = 12, Foreground = new SolidColorBrush(chrome.FgSecondary), TextWrapping = TextWrapping.Wrap });

        var supportGrid = new Grid { ColumnSpacing = 12 };
        supportGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        supportGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        Grid.SetColumn(supportText, 0);
        Grid.SetColumn(kofiBtn, 1);
        supportGrid.Children.Add(supportText);
        supportGrid.Children.Add(kofiBtn);
        page.Children.Add(chrome.WrapInCardBorder(supportGrid));

        var discStack = new StackPanel { Spacing = 8 };
        discStack.Children.Add(new TextBlock
        {
            Text = "Disclaimer & Legal Notice",
            FontSize = 13,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(chrome.FgPrimary),
        });
        discStack.Children.Add(new TextBlock
        {
            Text = $"{config.Title} is an independent open-source wrapper created solely to provide a focused desktop window for {service}. It has no affiliation, connection, or endorsement with Google LLC or Alphabet Inc. All {service} trademarks, logos, web interfaces, and intellectual property remain the exclusive property of Google LLC.",
            FontSize = 12.5,
            Foreground = new SolidColorBrush(chrome.FgSecondary),
            TextWrapping = TextWrapping.Wrap,
            LineHeight = 18.5,
        });
        discStack.Children.Add(new TextBlock
        {
            Text = "NO WARRANTY: THE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES, MISSED NOTIFICATIONS, OR OTHER LIABILITY ARISING FROM THE USE OF THIS SOFTWARE.",
            FontSize = 11,
            Opacity = 0.85,
            Foreground = new SolidColorBrush(chrome.FgSecondary),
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
        reviewLink.Click += (_, _) => onOpenWelcome();
        discStack.Children.Add(reviewLink);

        page.Children.Add(chrome.WrapInCardBorder(discStack));

        if (DesktopAppConfig.IsDebugPreviewMode)
        {
            var debugStack = new StackPanel { Spacing = 6 };
            debugStack.Children.Add(new TextBlock
            {
                Text = "Debug Visual Preview",
                FontSize = 13,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(chrome.FgPrimary),
            });
            debugStack.Children.Add(new TextBlock
            {
                Text = "Update badge is pinned in the titlebar. Jump to startup or error pages to inspect visuals:",
                FontSize = 12,
                Foreground = new SolidColorBrush(chrome.FgSecondary),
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

            linksGrid.Children.Add(MakeDebugLink("Startup / Welcome Page", () => onOpenWelcome(), 0, 0));
            linksGrid.Children.Add(MakeDebugLink("Offline Error Page", () => onPreviewErrorPage?.Invoke(null), 0, 1));
            linksGrid.Children.Add(MakeDebugLink("Timeout Error Page", () =>
                onPreviewErrorPage?.Invoke($"Connection timed out while reaching {service} servers (ERR_TIMED_OUT)."), 1, 0));
            linksGrid.Children.Add(MakeDebugLink("Reset to Live View", () => onClearErrorPage?.Invoke(), 1, 1));

            debugStack.Children.Add(linksGrid);
            page.Children.Add(chrome.WrapInCardBorder(debugStack));
        }

        return page;
    }
}
