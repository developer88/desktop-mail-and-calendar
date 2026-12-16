using Microsoft.UI;
using Microsoft.UI.Text;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Windows.UI;

namespace DesktopApps.Core;

internal sealed class SettingsPageChrome
{
    public bool IsDark { get; }
    public Color BgCard { get; }
    public Color BorderSubtle { get; }
    public Color BorderHover { get; }
    public Color FgPrimary { get; }
    public Color FgSecondary { get; }
    public Color FgIcon { get; }

    public SettingsPageChrome(bool isDark)
    {
        IsDark = isDark;
        BgCard = isDark ? Color.FromArgb(255, 0x2B, 0x2B, 0x2B) : Colors.White;
        BorderSubtle = isDark ? Color.FromArgb(18, 255, 255, 255) : Color.FromArgb(20, 0, 0, 0);
        BorderHover = isDark ? Color.FromArgb(42, 255, 255, 255) : Color.FromArgb(45, 0, 0, 0);
        FgPrimary = isDark ? Color.FromArgb(255, 0xF3, 0xF3, 0xF3) : Color.FromArgb(255, 0x1A, 0x1A, 0x1A);
        FgSecondary = isDark ? Color.FromArgb(255, 0xC2, 0xC2, 0xC2) : Color.FromArgb(255, 0x5D, 0x5D, 0x5D);
        FgIcon = isDark ? Color.FromArgb(255, 0xC4, 0xC7, 0xC5) : Color.FromArgb(255, 0x44, 0x47, 0x46);
    }

    public StackPanel CreatePageStack(string sectionDesc)
    {
        var stack = new StackPanel { Spacing = 4, HorizontalAlignment = HorizontalAlignment.Stretch };
        stack.Children.Add(new TextBlock
        {
            Text = sectionDesc,
            FontSize = 13,
            Foreground = new SolidColorBrush(FgSecondary),
            Margin = new Thickness(0, 0, 0, 10),
        });
        return stack;
    }

    public TextBlock CreateGroupLabel(string text) => new()
    {
        Text = text,
        FontSize = 12,
        FontWeight = FontWeights.SemiBold,
        Foreground = new SolidColorBrush(FgSecondary),
        Margin = new Thickness(2, 10, 0, 4),
    };

    public Border CreateCard(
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

        var icon = BrandAssets.CreateSvgIcon(iconName, FgIcon, 19);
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
            Foreground = new SolidColorBrush(FgPrimary),
            TextWrapping = TextWrapping.Wrap,
        });
        textStack.Children.Add(new TextBlock
        {
            Text = description,
            FontSize = 12,
            Foreground = new SolidColorBrush(FgSecondary),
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

    public Border WrapInCardBorder(UIElement child)
    {
        var borderBrush = new SolidColorBrush(BorderSubtle);
        var card = new Border
        {
            CornerRadius = new CornerRadius(6),
            Padding = new Thickness(16, 14, 16, 14),
            Background = new SolidColorBrush(BgCard),
            BorderBrush = borderBrush,
            BorderThickness = new Thickness(1),
            HorizontalAlignment = HorizontalAlignment.Stretch,
            Child = child,
        };
        card.PointerEntered += (_, _) => borderBrush.Color = BorderHover;
        card.PointerExited += (_, _) => borderBrush.Color = BorderSubtle;
        return card;
    }
}
