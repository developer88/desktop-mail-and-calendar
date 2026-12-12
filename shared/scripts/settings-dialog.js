/**
 * 4-tab Settings & About modal dialog (General, Accounts, Privacy, About).
 * Uses strict DOM methods (no innerHTML) to comply with Trusted Types CSP.
 */
(function(NS) {
  if (NS.__settingsDialogLoaded) return;
  NS.__settingsDialogLoaded = true;

  const isCalendar = NS.isCalendar;
  const createSvgIcon = NS.createSvgIcon;
  const getPref = NS.getPref;
  const setPref = NS.setPref;
  const triggerAction = NS.triggerAction;
  const initAccentColorSync = NS.initAccentColorSync;
  const createAvatarContent = NS.createAvatarContent;
  const sanitizeAccountName = NS.sanitizeAccountName;
  const fetchInitialAccountsState = NS.fetchInitialAccountsState;
  const getAppVersion = NS.getAppVersion;
  const checkForUpdates = NS.checkForUpdates;
  const showWelcomeSplash = function(isRevisit) {
    if (NS.showWelcomeSplash) NS.showWelcomeSplash(isRevisit);
  };

  // Settings Modal Dialog with 4 sections (General, Accounts, Privacy, About)
  function openSettingsDialog(initialTab) {
    if (document.getElementById('desktop-settings-overlay')) return;
    initAccentColorSync();
    const existingSplash = document.getElementById('desktop-splash-overlay');
    if (existingSplash) existingSplash.remove();

    const overlay = document.createElement('div');
    overlay.id = 'desktop-settings-overlay';

    const dialog = document.createElement('div');
    dialog.id = 'desktop-settings-dialog';

    // Body (full-height Windows 11 Mica NavigationView + layered content pane)
    const body = document.createElement('div');
    body.className = 'desktop-settings-body';

    // Sidebar navigation
    const nav = document.createElement('div');
    nav.className = 'desktop-settings-nav';
    nav.setAttribute('data-tauri-drag-region', 'deep');

    const brand = document.createElement('div');
    brand.className = 'desktop-settings-brand';
    brand.setAttribute('data-tauri-drag-region', 'deep');

    const brandIcon = document.createElement('div');
    brandIcon.className = 'desktop-settings-brand-icon';
    brandIcon.appendChild(createSvgIcon(isCalendar ? 'calendar-logo' : 'mail-logo'));

    const brandText = document.createElement('div');
    brandText.className = 'desktop-settings-brand-text';
    const brandTitle = document.createElement('div');
    brandTitle.className = 'desktop-settings-brand-title';
    brandTitle.textContent = isCalendar ? 'Desktop Calendar' : 'Desktop Mail';
    const brandSub = document.createElement('div');
    brandSub.className = 'desktop-settings-brand-sub';
    brandSub.textContent = 'Settings';
    brandText.appendChild(brandTitle);
    brandText.appendChild(brandSub);

    brand.appendChild(brandIcon);
    brand.appendChild(brandText);
    nav.appendChild(brand);

    const tabs = [
      { id: 'general', label: 'General', icon: 'gear' },
      { id: 'accounts', label: 'Accounts', icon: 'users' },
      { id: 'privacy', label: 'Privacy & permissions', icon: 'shield' },
      { id: 'about', label: 'About', icon: 'info' }
    ];

    const mainPane = document.createElement('div');
    mainPane.className = 'desktop-settings-main';

    const topbar = document.createElement('div');
    topbar.className = 'desktop-settings-topbar';
    topbar.setAttribute('data-tauri-drag-region', 'deep');

    const pageTitle = document.createElement('div');
    pageTitle.className = 'desktop-settings-page-title';

    const closeBtn = document.createElement('button');
    closeBtn.className = 'desktop-settings-close-btn';
    closeBtn.title = 'Close';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.appendChild(createSvgIcon('close'));
    closeBtn.addEventListener('click', closeSettingsDialog);

    topbar.appendChild(pageTitle);
    topbar.appendChild(closeBtn);

    const contentArea = document.createElement('div');
    contentArea.className = 'desktop-settings-content';

    mainPane.appendChild(topbar);
    mainPane.appendChild(contentArea);

    const startTab = (initialTab === 'about' || initialTab === 'privacy' || initialTab === 'accounts') ? initialTab : 'general';
    let currentTab = startTab;
    const navItems = {};

    function renderToggleCard(parent, iconName, title, desc, prefKey, defaultVal, onToggle) {
      const card = document.createElement('div');
      card.className = 'desktop-settings-card';

      const info = document.createElement('div');
      info.className = 'desktop-card-info';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'desktop-card-icon';
      iconWrap.appendChild(createSvgIcon(iconName));

      const textWrap = document.createElement('div');
      textWrap.className = 'desktop-card-text';

      const titleEl = document.createElement('div');
      titleEl.className = 'desktop-card-title';
      titleEl.textContent = title;

      const descEl = document.createElement('div');
      descEl.className = 'desktop-card-sub';
      descEl.textContent = desc;

      textWrap.appendChild(titleEl);
      textWrap.appendChild(descEl);
      info.appendChild(iconWrap);
      info.appendChild(textWrap);

      // Toggle switch
      const switchEl = document.createElement('div');
      switchEl.className = 'desktop-toggle-switch' + (getPref(prefKey, defaultVal) ? ' on' : '');

      const knob = document.createElement('div');
      knob.className = 'desktop-toggle-knob';
      switchEl.appendChild(knob);

      switchEl.addEventListener('click', () => {
        const isNowOn = !switchEl.classList.contains('on');
        if (isNowOn) {
          switchEl.classList.add('on');
        } else {
          switchEl.classList.remove('on');
        }
        setPref(prefKey, isNowOn);
        if (onToggle) onToggle(isNowOn);
      });

      card.appendChild(info);
      card.appendChild(switchEl);
      parent.appendChild(card);
      return { card, info, textWrap, switchEl };
    }

    function renderActionCard(parent, iconName, title, desc, btnText, onAction) {
      const card = document.createElement('div');
      card.className = 'desktop-settings-card';

      const info = document.createElement('div');
      info.className = 'desktop-card-info';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'desktop-card-icon';
      iconWrap.appendChild(createSvgIcon(iconName));

      const textWrap = document.createElement('div');
      textWrap.className = 'desktop-card-text';

      const titleEl = document.createElement('div');
      titleEl.className = 'desktop-card-title';
      titleEl.textContent = title;

      const descEl = document.createElement('div');
      descEl.className = 'desktop-card-sub';
      descEl.textContent = desc;

      textWrap.appendChild(titleEl);
      textWrap.appendChild(descEl);
      info.appendChild(iconWrap);
      info.appendChild(textWrap);

      const btn = document.createElement('button');
      btn.className = 'desktop-settings-action-btn';
      btn.textContent = btnText;
      btn.addEventListener('click', () => onAction(btn));

      card.appendChild(info);
      card.appendChild(btn);
      parent.appendChild(card);
    }

    function renderContent(tabId) {
      contentArea.scrollTop = 0;
      contentArea.scrollLeft = 0;
      contentArea.className = 'desktop-settings-content' + (tabId === 'about' ? ' about-view' : '');
      const activeTabObj = tabs.find((t) => t.id === tabId);
      pageTitle.textContent = activeTabObj ? activeTabObj.label : 'Settings';
      while (contentArea.firstChild) {
        contentArea.removeChild(contentArea.firstChild);
      }

      if (tabId === 'general') {
        const secDesc = document.createElement('div');
        secDesc.className = 'desktop-settings-section-desc';
        secDesc.textContent = 'Application preferences and system integration.';
        contentArea.appendChild(secDesc);

        const notifGroupLabel = document.createElement('div');
        notifGroupLabel.className = 'desktop-settings-group-label';
        notifGroupLabel.textContent = isCalendar ? 'Notifications' : 'Notifications & Taskbar';
        contentArea.appendChild(notifGroupLabel);

        // 1. Desktop Notifications (enabled by default)
        const notifCardData = renderToggleCard(
          contentArea,
          'bell',
          'Desktop Notifications',
          isCalendar
            ? 'Allow notifications for upcoming calendar events and reminders.'
            : 'Allow notifications for incoming emails.',
          'notifications_enabled',
          true,
          (enabled) => {
            if (typeof Notification !== 'undefined') {
              if (enabled) {
                Notification.requestPermission();
              }
            }
            if (window.__TAURI__ && window.__TAURI__.core) {
              window.__TAURI__.core.invoke('set_notifications_enabled', { enabled: Boolean(enabled) }).catch(() => {});
            }
          }
        );

        // Test Notification Action Button inline on the right next to the toggle switch
        const controlsRow = document.createElement('div');
        controlsRow.className = 'desktop-card-controls';
        const testBtn = document.createElement('button');
        testBtn.className = 'desktop-test-notif-btn';
        testBtn.textContent = 'Send test notification';
        testBtn.addEventListener('click', () => {
          testBtn.textContent = 'Notification sent';
          try {
            if (typeof Notification !== 'undefined') {
              new Notification(isCalendar ? 'Desktop Calendar' : 'Desktop Mail', {
                body: isCalendar
                  ? 'Notifications are working! You will receive alerts for upcoming events.'
                  : 'Notifications are working! You will receive alerts when new messages arrive.'
              });
            }
          } catch (_) {}
          setTimeout(() => {
            testBtn.textContent = 'Send test notification';
          }, 3000);
        });
        notifCardData.card.replaceChild(controlsRow, notifCardData.switchEl);
        controlsRow.appendChild(testBtn);
        controlsRow.appendChild(notifCardData.switchEl);

        // 1b. Taskbar Unread Badge Pill (Desktop Mail only, enabled by default)
        if (!isCalendar) {
          renderToggleCard(
            contentArea,
            'badge',
            'Taskbar Unread Badge',
            'Show unread email count pill on the taskbar icon.',
            'show_unread_badge',
            true,
            (enabled) => {
              if (window.__TAURI__ && window.__TAURI__.core) {
                window.__TAURI__.core.invoke('set_unread_badge_enabled', { enabled: Boolean(enabled) }).catch(() => {});
              }
            }
          );
        }

        const hotkeyGroupLabel = document.createElement('div');
        hotkeyGroupLabel.className = 'desktop-settings-group-label';
        hotkeyGroupLabel.textContent = 'Keyboard Shortcuts';
        contentArea.appendChild(hotkeyGroupLabel);

        const curAccountsForHotkey = NS.getAccountsState ? NS.getAccountsState() : null;

        function formatKeyEventToShortcut(e) {
          const mods = [];
          if (e.metaKey) mods.push('Win');
          if (e.ctrlKey) mods.push('Ctrl');
          if (e.altKey) mods.push('Alt');
          if (e.shiftKey) mods.push('Shift');
          if (mods.length === 0) return null;

          const rawKey = e.key || '';
          const modKeys = ['Control', 'Alt', 'Shift', 'Meta', 'OS'];
          if (modKeys.indexOf(rawKey) !== -1) return null;

          let keyLabel = '';
          if (/^[a-zA-Z0-9]$/.test(rawKey)) {
            keyLabel = rawKey.toUpperCase();
          } else if (/^F([1-9]|1[0-9]|2[0-4])$/i.test(rawKey)) {
            keyLabel = rawKey.toUpperCase();
          } else if (rawKey === ' ') {
            keyLabel = 'Space';
          } else if (rawKey === 'ArrowUp') {
            keyLabel = 'Up';
          } else if (rawKey === 'ArrowDown') {
            keyLabel = 'Down';
          } else if (rawKey === 'ArrowLeft') {
            keyLabel = 'Left';
          } else if (rawKey === 'ArrowRight') {
            keyLabel = 'Right';
          } else if (['Enter', 'Tab', 'Escape', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown'].indexOf(rawKey) !== -1) {
            keyLabel = rawKey;
          } else if (e.code && /^Key([A-Z])$/.test(e.code)) {
            keyLabel = e.code.slice(3);
          } else if (e.code && /^Digit([0-9])$/.test(e.code)) {
            keyLabel = e.code.slice(5);
          } else {
            return null;
          }

          return mods.concat([keyLabel]).join('+');
        }

        function renderHotkeyCard(opts) {
          const defaultShortcut = opts.defaultShortcut;
          const initialShortcut = (curAccountsForHotkey && typeof curAccountsForHotkey[opts.accountShortcutField] === 'string' && curAccountsForHotkey[opts.accountShortcutField].trim())
            ? curAccountsForHotkey[opts.accountShortcutField].trim()
            : getPref(opts.prefShortcutKey, defaultShortcut);

          const hotkeyCardData = renderToggleCard(
            contentArea,
            'keyboard',
            opts.title,
            opts.description,
            opts.prefEnabledKey,
            true,
            (enabled) => {
              applyHotkeyChange(Boolean(enabled), hotkeyInput.value);
            }
          );

          const hotkeyStatusEl = document.createElement('div');
          hotkeyStatusEl.className = 'desktop-hotkey-status';
          hotkeyCardData.textWrap.appendChild(hotkeyStatusEl);

          const hotkeyControls = document.createElement('div');
          hotkeyControls.className = 'desktop-card-controls';

          const hotkeyInput = document.createElement('input');
          hotkeyInput.type = 'text';
          hotkeyInput.className = 'desktop-hotkey-input';
          if (opts.inputClass) {
            hotkeyInput.classList.add(opts.inputClass);
          }
          hotkeyInput.value = initialShortcut;
          hotkeyInput.setAttribute('aria-label', opts.ariaLabel);
          hotkeyInput.title = 'Press a key combination or type a shortcut (e.g. ' + defaultShortcut + ') and press Enter';

          const hotkeyResetBtn = document.createElement('button');
          hotkeyResetBtn.type = 'button';
          hotkeyResetBtn.className = 'desktop-hotkey-reset-btn';
          hotkeyResetBtn.textContent = 'Reset';
          hotkeyResetBtn.title = 'Reset to ' + defaultShortcut;

          let lastCommittedShortcut = initialShortcut;

          function syncHotkeyResetVisibility(val) {
            if (val && val.trim() === defaultShortcut) {
              hotkeyResetBtn.classList.remove('visible');
            } else {
              hotkeyResetBtn.classList.add('visible');
            }
          }
          syncHotkeyResetVisibility(initialShortcut);

          function setHotkeyError(msg) {
            if (msg) {
              hotkeyStatusEl.textContent = msg;
              hotkeyStatusEl.classList.add('error');
            } else {
              hotkeyStatusEl.textContent = '';
              hotkeyStatusEl.classList.remove('error');
            }
          }

          function applyHotkeyChange(enabled, rawShortcut) {
            const shortcutStr = (rawShortcut || '').trim() || defaultShortcut;
            setPref(opts.prefEnabledKey, Boolean(enabled));
            setPref(opts.prefShortcutKey, shortcutStr);
            syncHotkeyResetVisibility(shortcutStr);
            setHotkeyError('');

            if (window.__TAURI__ && window.__TAURI__.core) {
              window.__TAURI__.core
                .invoke(opts.setCmd, { enabled: Boolean(enabled), shortcut: shortcutStr })
                .then((status) => {
                  if (status && status.shortcut) {
                    lastCommittedShortcut = status.shortcut;
                    hotkeyInput.value = status.shortcut;
                    setPref(opts.prefShortcutKey, status.shortcut);
                    syncHotkeyResetVisibility(status.shortcut);
                  }
                  if (status && status.error) {
                    setHotkeyError(status.error);
                  } else {
                    setHotkeyError('');
                  }
                })
                .catch((err) => {
                  setHotkeyError(typeof err === 'string' ? err : 'Invalid shortcut combination.');
                  hotkeyInput.value = lastCommittedShortcut;
                  syncHotkeyResetVisibility(lastCommittedShortcut);
                });
            } else {
              lastCommittedShortcut = shortcutStr;
            }
          }

          hotkeyInput.addEventListener('focus', () => {
            hotkeyInput.select();
          });

          hotkeyInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
              e.preventDefault();
              hotkeyInput.value = lastCommittedShortcut;
              hotkeyInput.blur();
              return;
            }
            if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
              e.preventDefault();
              const isEnabled = hotkeyCardData.switchEl.classList.contains('on');
              applyHotkeyChange(isEnabled, hotkeyInput.value);
              hotkeyInput.blur();
              return;
            }
            const captured = formatKeyEventToShortcut(e);
            if (captured) {
              e.preventDefault();
              e.stopPropagation();
              hotkeyInput.value = captured;
              const isEnabled = hotkeyCardData.switchEl.classList.contains('on');
              applyHotkeyChange(isEnabled, captured);
              hotkeyInput.blur();
            }
          });

          hotkeyInput.addEventListener('blur', () => {
            const val = hotkeyInput.value.trim();
            if (!val) {
              hotkeyInput.value = lastCommittedShortcut;
              syncHotkeyResetVisibility(lastCommittedShortcut);
            } else if (val !== lastCommittedShortcut) {
              const isEnabled = hotkeyCardData.switchEl.classList.contains('on');
              applyHotkeyChange(isEnabled, val);
            }
          });

          hotkeyResetBtn.addEventListener('click', () => {
            hotkeyInput.value = defaultShortcut;
            const isEnabled = hotkeyCardData.switchEl.classList.contains('on');
            applyHotkeyChange(isEnabled, defaultShortcut);
          });

          hotkeyCardData.card.replaceChild(hotkeyControls, hotkeyCardData.switchEl);
          hotkeyControls.appendChild(hotkeyInput);
          hotkeyControls.appendChild(hotkeyResetBtn);
          hotkeyControls.appendChild(hotkeyCardData.switchEl);

          if (window.__TAURI__ && window.__TAURI__.core) {
            window.__TAURI__.core.invoke(opts.getCmd).then((status) => {
              if (!status) return;
              if (typeof status.shortcut === 'string' && status.shortcut) {
                lastCommittedShortcut = status.shortcut;
                hotkeyInput.value = status.shortcut;
                syncHotkeyResetVisibility(status.shortcut);
              }
              if (status.error) {
                setHotkeyError(status.error);
              }
            }).catch(() => {});
          }
        }

        renderHotkeyCard({
          title: isCalendar ? 'Calendar View Shortcut' : 'Global Keyboard Shortcut',
          description: isCalendar
            ? 'Bring Desktop Calendar to the foreground and switch to Calendar view.'
            : 'Focus Desktop Mail and open compose from anywhere.',
          defaultShortcut: isCalendar ? 'Win+Alt+C' : 'Win+Alt+M',
          prefEnabledKey: 'global_hotkey_enabled',
          prefShortcutKey: 'global_hotkey_shortcut',
          accountShortcutField: 'global_hotkey_shortcut',
          getCmd: 'get_global_hotkey_status',
          setCmd: 'set_global_hotkey',
          ariaLabel: isCalendar ? 'Calendar view global keyboard shortcut' : 'Global keyboard shortcut',
          inputClass: 'desktop-hotkey-input-primary'
        });

        if (isCalendar) {
          renderHotkeyCard({
            title: 'Tasks View Shortcut',
            description: 'Bring Desktop Calendar to the foreground and switch to Tasks view.',
            defaultShortcut: 'Win+Alt+T',
            prefEnabledKey: 'tasks_hotkey_enabled',
            prefShortcutKey: 'tasks_hotkey_shortcut',
            accountShortcutField: 'tasks_hotkey_shortcut',
            getCmd: 'get_tasks_hotkey_status',
            setCmd: 'set_tasks_hotkey',
            ariaLabel: 'Tasks view global keyboard shortcut',
            inputClass: 'desktop-hotkey-input-tasks'
          });
        }

        const sysGroupLabel = document.createElement('div');
        sysGroupLabel.className = 'desktop-settings-group-label';
        sysGroupLabel.textContent = 'System Integration';
        contentArea.appendChild(sysGroupLabel);

        // 2. Open at login (off by default)
        renderToggleCard(
          contentArea,
          'login',
          'Open at login',
          isCalendar
            ? 'Start Desktop Calendar automatically when you sign into Windows.'
            : 'Start Desktop Mail automatically when you sign into Windows.',
          'open_at_login',
          false,
          (enabled) => {
            triggerAction(enabled ? 'autostart:on' : 'autostart:off');
          }
        );

        // 4. Default app instruction with deep link to Windows Settings
        renderActionCard(
          contentArea,
          'link',
          isCalendar ? 'Default Calendar App' : 'Default Email App',
          isCalendar
            ? 'To set as default for calendar links (.ics & webcal://), select Desktop Calendar under Default apps in Windows Settings.'
            : 'To set as default for mailto: links, select Desktop Mail under Default apps in Windows Settings.',
          'Open Windows Settings',
          () => {
            triggerAction('open:defaultapps');
          }
        );

        // 4. Protocol & file association registration
        renderActionCard(
          contentArea,
          'link',
          isCalendar ? 'Protocol & File Associations' : 'Protocol Associations',
          isCalendar
            ? 'Ensure webcal://, webcals:// protocols and .ics file associations are registered with Windows.'
            : 'Ensure mailto: protocol association is registered with Windows.',
          'Register Associations',
          (btn) => {
            btn.disabled = true;
            btn.textContent = 'Registering...';
            if ((window.__DESKTOP_SHELL_ONLY__ || window.__DESKTOP_DIALOG_MODE__) && typeof window !== 'undefined' && window.__TAURI__ && window.__TAURI__.core) {
              window.__TAURI__.core.invoke('register_app_protocols')
                .then(() => {
                  btn.textContent = 'Registered ✓';
                  setTimeout(() => {
                    btn.disabled = false;
                    btn.textContent = 'Register Associations';
                  }, 2500);
                })
                .catch(() => {
                  btn.textContent = 'Registration Failed';
                  setTimeout(() => {
                    btn.disabled = false;
                    btn.textContent = 'Register Associations';
                  }, 3000);
                });
            } else {
              triggerAction('register:protocols');
              btn.textContent = 'Registered ✓';
              setTimeout(() => {
                btn.disabled = false;
                btn.textContent = 'Register Associations';
              }, 2500);
            }
          }
        );
      } else if (tabId === 'accounts') {
        const accountsSectionDesc = document.createElement('div');
        accountsSectionDesc.className = 'desktop-settings-section-desc';
        accountsSectionDesc.textContent = 'Manage connected Google accounts, notifications, and unread badges.';
        contentArea.appendChild(accountsSectionDesc);

        const headerRow = document.createElement('div');
        headerRow.className = 'desktop-accounts-header';

        const headerText = document.createElement('div');
        const secTitle = document.createElement('div');
        secTitle.className = 'desktop-accounts-header-title';
        secTitle.textContent = 'Google Accounts';
        const secDesc = document.createElement('div');
        secDesc.className = 'desktop-accounts-header-sub';
        secDesc.textContent = 'All accounts stay active in the background for notifications and unread counts.';
        headerText.appendChild(secTitle);
        headerText.appendChild(secDesc);

        const addBtn = document.createElement('button');
        addBtn.id = 'desktop-accounts-add-btn';
        addBtn.className = 'desktop-accounts-add-btn';
        addBtn.appendChild(createSvgIcon('plus'));
        const addLabel = document.createElement('span');
        addLabel.textContent = 'Add account';
        addBtn.appendChild(addLabel);
        addBtn.addEventListener('click', () => {
          if (window.__TAURI__ && window.__TAURI__.core) {
            window.__TAURI__.core.invoke('add_account').catch(() => {});
          }
        });

        headerRow.appendChild(headerText);
        headerRow.appendChild(addBtn);
        contentArea.appendChild(headerRow);

        const listContainer = document.createElement('div');
        listContainer.id = 'desktop-accounts-list';
        contentArea.appendChild(listContainer);

        function renderAccountsList() {
          while (listContainer.firstChild) {
            listContainer.removeChild(listContainer.firstChild);
          }
          const curAccountsState = NS.getAccountsState ? NS.getAccountsState() : null;
          const list = (curAccountsState && Array.isArray(curAccountsState.accounts)) ? curAccountsState.accounts : [];
          list.forEach((acc, idx) => {
            const isActive = acc.id === curAccountsState.active_account_id;
            const card = document.createElement('div');
            card.className = 'desktop-settings-card desktop-account-card' + (isActive ? ' active-card' : '');

            const left = document.createElement('div');
            left.className = 'desktop-account-row-left';

            const avatarWrap = document.createElement('div');
            avatarWrap.className = 'desktop-account-row-avatar';
            avatarWrap.appendChild(createAvatarContent(acc, idx, 'desktop-account-avatar-img', 'desktop-account-avatar-fallback'));

            const meta = document.createElement('div');
            meta.className = 'desktop-account-row-meta';

            const nameRow = document.createElement('div');
            nameRow.className = 'desktop-account-row-name';
            const cleanName = sanitizeAccountName(acc.name);
            const nameSpan = document.createElement('span');
            nameSpan.textContent = cleanName || acc.email || ('Account ' + (idx + 1));
            nameRow.appendChild(nameSpan);

            if (isActive) {
              const activeBadge = document.createElement('span');
              activeBadge.className = 'desktop-account-active-badge';
              activeBadge.textContent = 'Active';
              nameRow.appendChild(activeBadge);
            }

            const emailRow = document.createElement('div');
            emailRow.className = 'desktop-account-row-email';
            emailRow.textContent = acc.email || 'Sign in to sync this account';

            meta.appendChild(nameRow);
            meta.appendChild(emailRow);
            left.appendChild(avatarWrap);
            left.appendChild(meta);

            const actions = document.createElement('div');
            actions.className = 'desktop-account-row-actions';

            if (!isActive) {
              const switchBtn = document.createElement('button');
              switchBtn.className = 'desktop-account-action-btn';
              switchBtn.textContent = 'Switch';
              switchBtn.addEventListener('click', () => {
                if (window.__TAURI__ && window.__TAURI__.core) {
                  window.__TAURI__.core.invoke('switch_account', { accountId: acc.id }).catch(() => {});
                }
              });
              actions.appendChild(switchBtn);
            }

            if (list.length > 1) {
              const removeBtn = document.createElement('button');
              removeBtn.className = 'desktop-account-action-btn danger';
              removeBtn.textContent = 'Remove';
              removeBtn.addEventListener('click', () => {
                if (window.__TAURI__ && window.__TAURI__.core) {
                  window.__TAURI__.core.invoke('remove_account', { accountId: acc.id }).catch(() => {});
                }
              });
              actions.appendChild(removeBtn);
            }

            card.appendChild(left);
            card.appendChild(actions);
            listContainer.appendChild(card);
          });
        }

        if (NS.setActiveAccountsRerender) {
          NS.setActiveAccountsRerender(renderAccountsList);
        }
        renderAccountsList();
        fetchInitialAccountsState();
      } else if (tabId === 'privacy') {
        const secDesc = document.createElement('div');
        secDesc.className = 'desktop-settings-section-desc';
        secDesc.textContent = isCalendar
          ? 'Control what device hardware and capabilities Calendar can access.'
          : 'Control what device hardware and capabilities Mail can access.';

        contentArea.appendChild(secDesc);

        // Permissions needed for calls and media (all off by default)
        renderToggleCard(
          contentArea,
          'mic',
          'Microphone',
          isCalendar
            ? 'Allow voice calls and meetings inside Calendar to access your microphone.'
            : 'Allow Desktop Mail to access your microphone for audio and voice calls.',
          'perm_mic',
          false
        );

        renderToggleCard(
          contentArea,
          'camera',
          'Camera',
          isCalendar
            ? 'Allow video calls and meetings inside Calendar to access your camera.'
            : 'Allow Desktop Mail to access your camera for video calls.',
          'perm_camera',
          false
        );

        renderToggleCard(
          contentArea,
          'location',
          'Location',
          isCalendar
            ? 'Allow Desktop Calendar to access approximate location for event addresses and directions.'
            : 'Allow Desktop Mail to access approximate location for security alerts and sign-in verification.',
          'perm_location',
          false
        );

        // Reset stored permissions inside Privacy section
        const resetWrap = document.createElement('div');
        resetWrap.className = 'desktop-privacy-reset-wrap';

        const resetBtn = document.createElement('button');
        resetBtn.className = 'desktop-reset-btn';
        resetBtn.textContent = 'Reset stored permissions';
        resetBtn.addEventListener('click', () => {
          ['notifications_enabled', 'show_unread_badge', 'open_at_login', 'perm_mic', 'perm_camera', 'perm_location'].forEach((k) => {
            try { localStorage.removeItem('desktop_pref_' + k); } catch (_) {}
          });
          try { localStorage.removeItem('desktop_first_run_completed'); } catch (_) {}
          renderContent('privacy');
        });

        resetWrap.appendChild(resetBtn);
        contentArea.appendChild(resetWrap);
      } else if (tabId === 'about') {
        const aboutSectionDesc = document.createElement('div');
        aboutSectionDesc.className = 'desktop-settings-section-desc';
        aboutSectionDesc.textContent = isCalendar
          ? 'An independent, unofficial wrapper for Google Calendar.'
          : 'An independent, unofficial wrapper for Gmail.';
        contentArea.appendChild(aboutSectionDesc);

        // Version & Check for Updates row
        const verRow = document.createElement('div');
        verRow.className = 'desktop-settings-card desktop-version-row';

        const verLeft = document.createElement('div');
        verLeft.className = 'desktop-version-label';
        verLeft.textContent = 'Build Version ';
        const verNum = document.createElement('span');
        verNum.className = 'desktop-version-num';
        verNum.textContent = (typeof window !== 'undefined' && window.APP_VERSION) ? window.APP_VERSION : '0.0.0-dev';
        verLeft.appendChild(verNum);

        const updateBtn = document.createElement('button');
        updateBtn.className = 'desktop-update-btn';
        updateBtn.textContent = 'Check for Updates';

        const curUpdateInfo = NS.getActiveUpdateInfo ? NS.getActiveUpdateInfo() : null;
        const curUpdateState = NS.getActiveUpdateState ? NS.getActiveUpdateState() : null;
        let targetUpdateUrl = curUpdateInfo ? curUpdateInfo.url : null;
        if (curUpdateInfo && curUpdateInfo.readyToInstall) {
          updateBtn.textContent = 'Restart to update (v' + curUpdateInfo.version + ')';
          updateBtn.style.background = isCalendar ? '#16a34a' : '#ea580c';
          updateBtn.style.color = '#ffffff';
          updateBtn.style.borderColor = 'transparent';
        } else if (curUpdateState && curUpdateState.status === 'downloading') {
          updateBtn.disabled = true;
          updateBtn.textContent = 'Downloading v' + (curUpdateState.availableVersion || '') + '...';
        } else if (targetUpdateUrl && curUpdateInfo) {
          updateBtn.textContent = 'Download ' + curUpdateInfo.tag + ' ↗';
          updateBtn.style.background = isCalendar ? '#16a34a' : '#ea580c';
          updateBtn.style.color = '#ffffff';
          updateBtn.style.borderColor = 'transparent';
        }

        updateBtn.addEventListener('click', () => {
          const latestInfo = NS.getActiveUpdateInfo ? NS.getActiveUpdateInfo() : curUpdateInfo;
          if (latestInfo && latestInfo.readyToInstall && NS.triggerRestartToUpdate) {
            NS.triggerRestartToUpdate(updateBtn);
            return;
          }
          if (targetUpdateUrl) {
            window.open(targetUpdateUrl, '_blank');
            return;
          }

          updateBtn.disabled = true;
          updateBtn.textContent = 'Checking for updates...';

          if (typeof window !== 'undefined' && window.__TAURI__ && window.__TAURI__.core) {
            window.__TAURI__.core.invoke('check_for_updates')
              .then((st) => {
                if (NS.setUpdateState) NS.setUpdateState(st);
                if (st && st.status === 'ready') {
                  updateBtn.disabled = false;
                  updateBtn.textContent = 'Restart to update (v' + (st.availableVersion || '') + ')';
                  updateBtn.style.background = isCalendar ? '#16a34a' : '#ea580c';
                  updateBtn.style.color = '#ffffff';
                  updateBtn.style.borderColor = 'transparent';
                  return;
                }
                if (st && st.status === 'error' && st.releaseUrl) {
                  targetUpdateUrl = st.releaseUrl;
                  updateBtn.disabled = false;
                  updateBtn.textContent = 'Download ' + (st.availableTag || '') + ' ↗';
                  return;
                }
                updateBtn.textContent = 'You are on the latest version (v' + getAppVersion() + ')';
                setTimeout(() => {
                  updateBtn.disabled = false;
                  updateBtn.textContent = 'Check for Updates';
                }, 3500);
              })
              .catch(() => {
                updateBtn.textContent = 'You are on the latest version (v' + getAppVersion() + ')';
                setTimeout(() => {
                  updateBtn.disabled = false;
                  updateBtn.textContent = 'Check for Updates';
                }, 3000);
              });
            return;
          }

          checkForUpdates(false)
            .then((res) => {
              if (res && res.updateAvailable) {
                targetUpdateUrl = res.url;
                updateBtn.disabled = false;
                updateBtn.textContent = 'Download ' + res.tag + ' ↗';
                updateBtn.style.background = isCalendar ? '#16a34a' : '#ea580c';
                updateBtn.style.color = '#ffffff';
                updateBtn.style.borderColor = 'transparent';
              } else {
                updateBtn.textContent = 'You are on the latest version (v' + getAppVersion() + ')';
                setTimeout(() => {
                  updateBtn.disabled = false;
                  updateBtn.textContent = 'Check for Updates';
                }, 3500);
              }
            })
            .catch(() => {
              updateBtn.textContent = 'You are on the latest version (v' + getAppVersion() + ')';
              setTimeout(() => {
                updateBtn.disabled = false;
                updateBtn.textContent = 'Check for Updates';
              }, 3000);
            });
        });

        verRow.appendChild(verLeft);
        verRow.appendChild(updateBtn);
        contentArea.appendChild(verRow);

        // Buy Me a Coffee / Support Card
        const supportCard = document.createElement('div');
        supportCard.className = 'desktop-settings-card';

        const supportInfo = document.createElement('div');
        supportInfo.className = 'desktop-card-info';
        const supportText = document.createElement('div');
        supportText.className = 'desktop-card-text';
        const supportTitle = document.createElement('div');
        supportTitle.className = 'desktop-card-title';
        supportTitle.textContent = 'Support Development';
        const supportSub = document.createElement('div');
        supportSub.className = 'desktop-card-sub';
        supportSub.textContent = 'Free and open source. Contributions help keep updates coming.';
        supportText.appendChild(supportTitle);
        supportText.appendChild(supportSub);
        supportInfo.appendChild(supportText);

        const coffeeRow = document.createElement('div');
        coffeeRow.className = 'desktop-about-coffee-row';

        const coffeeLink = document.createElement('a');
        coffeeLink.href = 'https://ko-fi.com/O5K12AQJGT';
        coffeeLink.target = '_blank';
        coffeeLink.rel = 'noopener noreferrer';
        coffeeLink.title = 'Buy Me a Coffee at ko-fi.com';

        const coffeeImg = document.createElement('img');
        coffeeImg.height = 36;
        coffeeImg.style.border = '0px';
        coffeeImg.style.height = '36px';
        coffeeImg.style.display = 'block';
        coffeeImg.src = NS.KOFI_BADGE_DATA_URI;
        coffeeImg.setAttribute('border', '0');
        coffeeImg.alt = 'Buy Me a Coffee at ko-fi.com';

        coffeeLink.appendChild(coffeeImg);
        coffeeRow.appendChild(coffeeLink);

        coffeeLink.addEventListener('click', (e) => {
          e.preventDefault();
          if (typeof window !== 'undefined' && window.__TAURI__ && window.__TAURI__.core) {
            window.__TAURI__.core.invoke('open_external_url', { url: 'https://ko-fi.com/O5K12AQJGT' }).catch(() => {
              window.open('https://ko-fi.com/O5K12AQJGT', '_blank');
            });
          } else {
            window.open('https://ko-fi.com/O5K12AQJGT', '_blank');
          }
        });

        supportCard.appendChild(supportInfo);
        supportCard.appendChild(coffeeRow);
        contentArea.appendChild(supportCard);

        // Disclaimer Box
        const discBox = document.createElement('div');
        discBox.className = 'desktop-disclaimer-box';

        const discTitle = document.createElement('div');
        discTitle.className = 'desktop-disclaimer-title';
        discTitle.textContent = 'Disclaimer & Legal Notice';

        const discText = document.createElement('div');
        discText.textContent = isCalendar
          ? 'Desktop Calendar is an independent open-source wrapper created solely to provide a focused desktop window for Google Calendar. It has no affiliation, connection, or endorsement with Google LLC or Alphabet Inc. All Google Calendar trademarks, logos, web interfaces, and intellectual property remain the exclusive property of Google LLC.'
          : 'Desktop Mail is an independent open-source wrapper created solely to provide a focused desktop window for Gmail. It has no affiliation, connection, or endorsement with Google LLC or Alphabet Inc. All Gmail trademarks, logos, web interfaces, and intellectual property remain the exclusive property of Google LLC.';

        const discLiability = document.createElement('div');
        discLiability.style.marginTop = '8px';
        discLiability.style.fontSize = '11px';
        discLiability.style.opacity = '0.85';
        discLiability.textContent = 'NO WARRANTY: THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES, MISSED NOTIFICATIONS, OR OTHER LIABILITY ARISING FROM THE USE OF THIS SOFTWARE.';

        discBox.appendChild(discTitle);
        discBox.appendChild(discText);
        discBox.appendChild(discLiability);

        const noticeLink = document.createElement('button');
        noticeLink.className = 'desktop-about-link-btn';
        noticeLink.textContent = 'Review Welcome & Privacy Notice';
        noticeLink.addEventListener('click', () => {
          if (window.__DESKTOP_DIALOG_MODE__) {
            if (window.__desktop_open_dialog_mode) {
              window.__desktop_open_dialog_mode('welcome', true);
            }
            return;
          }
          closeSettingsDialog();
          showWelcomeSplash(true);
        });
        discBox.appendChild(noticeLink);

        contentArea.appendChild(discBox);
      }
    }

    tabs.forEach((tab) => {
      const navItem = document.createElement('div');
      navItem.className = 'desktop-settings-nav-item' + (tab.id === currentTab ? ' active' : '');
      navItem.appendChild(createSvgIcon(tab.icon));

      const label = document.createElement('span');
      label.textContent = tab.label;
      navItem.appendChild(label);

      navItem.addEventListener('click', () => {
        if (currentTab === tab.id) return;
        currentTab = tab.id;
        Object.keys(navItems).forEach((id) => {
          if (id === tab.id) {
            navItems[id].classList.add('active');
          } else {
            navItems[id].classList.remove('active');
          }
        });
        renderContent(tab.id);
      });

      navItems[tab.id] = navItem;
      nav.appendChild(navItem);
    });

    body.appendChild(nav);
    body.appendChild(mainPane);

    // Initial render
    renderContent(startTab);

    dialog.appendChild(body);
    overlay.appendChild(dialog);

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        closeSettingsDialog();
      }
    });

    (document.body || document.documentElement).appendChild(overlay);
  }

  window.__desktop_open_dialog_mode = function(mode, isRevisit) {
    window.__DESKTOP_DIALOG_MODE__ = mode;
    if (mode === 'welcome') {
      const existingSettings = document.getElementById('desktop-settings-overlay');
      if (existingSettings) existingSettings.remove();
      if (window.__TAURI__ && window.__TAURI__.core) {
        window.__TAURI__.core.invoke('resize_dialog', { mode: 'welcome' }).catch(() => {});
      }
      if (!document.getElementById('desktop-splash-overlay')) {
        showWelcomeSplash(Boolean(isRevisit));
      }
      return;
    }
    const existingSplash = document.getElementById('desktop-splash-overlay');
    if (existingSplash) existingSplash.remove();
    const targetTab = (mode === 'about' || mode === 'privacy' || mode === 'accounts') ? mode : 'general';
    const existingSettings = document.getElementById('desktop-settings-overlay');
    if (!existingSettings) {
      openSettingsDialog(targetTab);
      return;
    }
    const navItems = existingSettings.querySelectorAll('.desktop-settings-nav-item');
    const tabOrder = ['general', 'accounts', 'privacy', 'about'];
    const idx = tabOrder.indexOf(targetTab);
    if (idx >= 0 && navItems[idx]) {
      navItems[idx].click();
    }
    const contentEl = existingSettings.querySelector('.desktop-settings-content');
    if (contentEl) {
      contentEl.scrollTop = 0;
    }
  };

  function closeSettingsDialog() {
    if (window.__DESKTOP_DIALOG_MODE__ && window.__TAURI__ && window.__TAURI__.core) {
      window.__TAURI__.core.invoke('close_dialog').catch(() => {});
      return;
    }
    const overlay = document.getElementById('desktop-settings-overlay');
    if (overlay) overlay.remove();
  }

  NS.openSettingsDialog = openSettingsDialog;
  NS.closeSettingsDialog = closeSettingsDialog;

  window.__desktop_ui = window.__desktop_ui || {};
  window.__desktop_ui.openSettings = function(tab) { openSettingsDialog(tab); };
  window.__desktop_ui.closeSettings = closeSettingsDialog;

  // Handle Escape key inside standalone Dialog WebView
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('desktop-settings-overlay')) {
      closeSettingsDialog();
    }
  });

  // Auto-open requested dialog when running in standalone Dialog WebView
  function initDialogMode() {
    if (!window.__DESKTOP_DIALOG_MODE__) return;
    if (!document.body) {
      setTimeout(initDialogMode, 16);
      return;
    }
    const mode = window.__DESKTOP_DIALOG_MODE__;
    if (!document.getElementById('desktop-settings-overlay') && !document.getElementById('desktop-splash-overlay')) {
      if (mode === 'welcome') {
        showWelcomeSplash(false);
      } else if (mode === 'about') {
        openSettingsDialog('about');
      } else {
        openSettingsDialog('general');
      }
    }
    fetchInitialAccountsState();
  }

  if (window.__DESKTOP_DIALOG_MODE__) {
    initDialogMode();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initDialogMode);
    }
  }
})(window.__desktop = window.__desktop || {});
