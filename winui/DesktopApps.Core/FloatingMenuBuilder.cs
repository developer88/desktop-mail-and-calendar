using System;
using Microsoft.UI;
using Microsoft.UI.Text;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Controls.Primitives;
using Microsoft.UI.Xaml.Media;
using Windows.UI;

namespace DesktopApps.Core;

internal static class FloatingMenuBuilder
{
    public static (Flyout Flyout, Button ZoomResetButton) Build(
        Action onReload,
        Action<double> onZoomDelta,
        Action onZoomReset,
        Action onToggleFullscreen,
        Action<int> onOpenSettings,
        Action onExit)
    {
        var isDark = Application.Current.RequestedTheme == ApplicationTheme.Dark;
        var fg = isDark ? Color.FromArgb(255, 0xF3, 0xF3, 0xF3) : Color.FromArgb(255, 0x1F, 0x1F, 0x1F);
        var fgIcon = isDark ? Color.FromArgb(255, 0xC4, 0xC7, 0xC5) : Color.FromArgb(255, 0x5F, 0x63, 0x68);
        var exitRed = Color.FromArgb(255, 0xD9, 0x30, 0x25);

        Flyout? flyout = null;
        var panel = new StackPanel { Spacing = 1, Width = 216 };

        panel.Children.Add(CreateMenuRow("reload", "Reload", "Ctrl+R", fgIcon, fg, () =>
        {
            flyout?.Hide();
            onReload();
        }));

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
        zoomOutBtn.Click += (_, _) => onZoomDelta(-0.1);

        var zoomResetButton = new Button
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
        zoomResetButton.Click += (_, _) => onZoomReset();
        ToolTipService.SetToolTip(zoomResetButton, "Reset Zoom (Ctrl+0)");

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
        zoomInBtn.Click += (_, _) => onZoomDelta(0.1);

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
                Children = { zoomOutBtn, zoomResetButton, zoomInBtn },
            },
        };
        Grid.SetColumn(zoomPill, 2);
        zoomRow.Children.Add(zoomPill);
        panel.Children.Add(zoomRow);

        panel.Children.Add(CreateMenuRow("fullscreen", "Fullscreen", "F11", fgIcon, fg, () =>
        {
            flyout?.Hide();
            onToggleFullscreen();
        }));

        panel.Children.Add(new MenuFlyoutSeparator { Margin = new Thickness(6, 3, 6, 3) });

        panel.Children.Add(CreateMenuRow("gear", "Settings...", "", fgIcon, fg, () =>
        {
            flyout?.Hide();
            onOpenSettings(0);
        }));

        panel.Children.Add(CreateMenuRow("info", "About", "", fgIcon, fg, () =>
        {
            flyout?.Hide();
            onOpenSettings(3);
        }));

        panel.Children.Add(new MenuFlyoutSeparator { Margin = new Thickness(6, 3, 6, 3) });

        panel.Children.Add(CreateMenuRow("exit", "Exit", "Alt+F4", exitRed, exitRed, () =>
        {
            flyout?.Hide();
            onExit();
        }));

        flyout = new Flyout
        {
            Placement = FlyoutPlacementMode.BottomEdgeAlignedRight,
            Content = panel,
        };

        return (flyout, zoomResetButton);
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
}
