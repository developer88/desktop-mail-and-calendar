using System;
using Microsoft.UI;
using Microsoft.UI.Text;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Windows.UI;

namespace DesktopApps.Core;

internal static class SettingsAccountsPage
{
    public static StackPanel Build(
        SettingsPageChrome chrome,
        DesktopAppConfig config,
        AccountsState state,
        Action onStateChanged,
        Action<string> onSwitchAccount,
        Action onAddAccount,
        Action<string>? onRemoveAccount)
    {
        var page = chrome.CreatePageStack("Manage connected accounts, notifications, and unread badges.");

        var headerRow = new Grid { Margin = new Thickness(0, 0, 0, 8), ColumnSpacing = 12 };
        headerRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        headerRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var headerText = new StackPanel { Spacing = 2 };
        headerText.Children.Add(new TextBlock
        {
            Text = "Connected Accounts",
            FontSize = 14,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(chrome.FgPrimary),
        });
        headerText.Children.Add(new TextBlock
        {
            Text = "All accounts stay active in the background for notifications and unread counts.",
            FontSize = 12,
            Foreground = new SolidColorBrush(chrome.FgSecondary),
            TextWrapping = TextWrapping.Wrap,
        });
        Grid.SetColumn(headerText, 0);
        headerRow.Children.Add(headerText);

        var addBtn = FluentStyles.CreateIconTextButton(
            "plus",
            "Add account",
            FluentStyles.Win11Blue,
            FluentStyles.Win11BlueHover,
            FluentStyles.Win11BluePressed,
            iconSize: 13,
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

            for (var i = 0; i < state.Accounts.Count; i++)
            {
                var acc = state.Accounts[i];
                var isActive = acc.Id == state.ActiveAccountId;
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

                var subtitle = acc.GetSubtitle(i);
                var meta = new StackPanel { Spacing = 2, VerticalAlignment = VerticalAlignment.Center };
                var nameRow = new StackPanel
                {
                    Orientation = Orientation.Horizontal,
                    Spacing = 8,
                    VerticalAlignment = VerticalAlignment.Center,
                };
                nameRow.Children.Add(new TextBlock
                {
                    Text = label,
                    FontSize = 13.5,
                    FontWeight = FontWeights.SemiBold,
                    Foreground = new SolidColorBrush(chrome.FgPrimary),
                    VerticalAlignment = VerticalAlignment.Center,
                    TextTrimming = TextTrimming.CharacterEllipsis,
                });
                if (isActive)
                {
                    nameRow.Children.Add(FluentStyles.CreateStatusPill("Active", FluentStyles.Win11Blue));
                }
                meta.Children.Add(nameRow);
                if (subtitle is not null)
                {
                    meta.Children.Add(new TextBlock
                    {
                        Text = subtitle,
                        FontSize = 12,
                        Foreground = new SolidColorBrush(chrome.FgSecondary),
                        TextTrimming = TextTrimming.CharacterEllipsis,
                    });
                }
                Grid.SetColumn(meta, 1);
                rowGrid.Children.Add(meta);

                var actions = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8, VerticalAlignment = VerticalAlignment.Center };
                if (state.Accounts.Count > 1)
                {
                    var removeBtn = FluentStyles.CreateDangerOutlineButton("Remove", chrome.IsDark);
                    var id = acc.Id;
                    removeBtn.Tapped += (_, e) => e.Handled = true;
                    removeBtn.Click += (_, _) =>
                    {
                        if (onRemoveAccount is not null)
                        {
                            onRemoveAccount(id);
                            PopulateAccountsList();
                        }
                        else if (state.RemoveAccount(id))
                        {
                            AccountsStore.Save(config, state);
                            onStateChanged();
                            PopulateAccountsList();
                        }
                    };
                    actions.Children.Add(removeBtn);
                }
                Grid.SetColumn(actions, 2);
                rowGrid.Children.Add(actions);

                var cardBrush = new SolidColorBrush(isActive ? FluentStyles.Win11Blue : chrome.BorderSubtle);
                var card = new Border
                {
                    CornerRadius = new CornerRadius(6),
                    Padding = new Thickness(isActive ? 14 : 16, 12, 16, 12),
                    Margin = new Thickness(0, 0, 0, 4),
                    Background = new SolidColorBrush(chrome.BgCard),
                    BorderBrush = cardBrush,
                    BorderThickness = isActive ? new Thickness(3, 1, 1, 1) : new Thickness(1),
                    Child = rowGrid,
                };
                if (!isActive)
                {
                    var id = acc.Id;
                    ToolTipService.SetToolTip(card, "Click to switch to this account");
                    card.PointerEntered += (_, _) => cardBrush.Color = chrome.BorderHover;
                    card.PointerExited += (_, _) => cardBrush.Color = chrome.BorderSubtle;
                    card.Tapped += (_, _) =>
                    {
                        onSwitchAccount(id);
                        PopulateAccountsList();
                    };
                }
                accountsListPanel.Children.Add(card);
            }
        }

        addBtn.Click += (_, _) =>
        {
            onAddAccount();
            PopulateAccountsList();
        };
        Grid.SetColumn(addBtn, 1);
        headerRow.Children.Add(addBtn);
        page.Children.Add(headerRow);

        PopulateAccountsList();
        page.Children.Add(accountsListPanel);

        return page;
    }
}
