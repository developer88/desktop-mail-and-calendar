/**
 * Background GitHub release update checker & titlebar update pill controller.
 */
(function(NS) {
  if (NS.__updateCheckerLoaded) return;
  NS.__updateCheckerLoaded = true;

  const isCalendar = NS.isCalendar;
  const createSvgIcon = NS.createSvgIcon;

  // Application Version & Update Management (injected via window.APP_VERSION from Cargo)
  const fallbackVer = '0.0.0';

  function getAppVersion() {
    return (typeof window !== 'undefined' && window.APP_VERSION) || fallbackVer;
  }

  function isNewerVersion(latest, current) {
    const p1 = latest.split('.').map((n) => parseInt(n, 10) || 0);
    const p2 = current.split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
      const num1 = p1[i] || 0;
      const num2 = p2[i] || 0;
      if (num1 > num2) return true;
      if (num1 < num2) return false;
    }
    return false;
  }

  let activeUpdateInfo = null;
  let activeUpdateState = null;

  function updateTitlebarPill(version, releaseUrl, readyToInstall) {
    activeUpdateInfo = Object.assign({}, activeUpdateInfo || {}, {
      version: version,
      tag: 'v' + version,
      url: releaseUrl,
      readyToInstall: Boolean(readyToInstall)
    });
    let pill = document.getElementById('desktop-caption-update-pill');
    if (pill) {
      pill.style.display = 'inline-flex';
      pill.title = readyToInstall
        ? ('Restart to update (v' + version + ')')
        : ('Update available (v' + version + ')');
    }
  }

  function triggerRestartToUpdate(btn) {
    if (typeof window !== 'undefined' && window.__TAURI__ && window.__TAURI__.core) {
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Restarting...';
      }
      window.__TAURI__.core.invoke('restart_to_update').catch(() => {
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Restart to update';
        }
        if (activeUpdateInfo && activeUpdateInfo.url) {
          window.open(activeUpdateInfo.url, '_blank');
        }
      });
      return;
    }
    if (activeUpdateInfo && activeUpdateInfo.url) {
      window.open(activeUpdateInfo.url, '_blank');
    }
  }

  function setUpdateState(state) {
    if (!state || typeof state !== 'object') return;
    activeUpdateState = state;
    if (state.status === 'ready' && state.availableVersion) {
      const releaseUrl = state.releaseUrl || ('https://github.com/developer88/desktop-mail-and-calendar/releases/tag/' + (state.availableTag || ('v' + state.availableVersion)));
      activeUpdateInfo = {
        version: state.availableVersion,
        tag: state.availableTag || ('v' + state.availableVersion),
        url: releaseUrl,
        readyToInstall: true,
        installerPath: state.installerPath || null
      };
      updateTitlebarPill(state.availableVersion, releaseUrl, true);
    } else if (state.status === 'downloading' && state.availableVersion) {
      activeUpdateInfo = {
        version: state.availableVersion,
        tag: state.availableTag || ('v' + state.availableVersion),
        url: state.releaseUrl || ('https://github.com/developer88/desktop-mail-and-calendar/releases/tag/' + (state.availableTag || ('v' + state.availableVersion))),
        readyToInstall: false
      };
    } else if (state.status === 'idle') {
      activeUpdateInfo = null;
      const pill = document.getElementById('desktop-caption-update-pill');
      if (pill) pill.style.display = 'none';
    }
  }

  function showUpdateBanner(version, releaseUrl) {
    updateTitlebarPill(version, releaseUrl, false);
  }

  function dismissUpdateBanner(version) {
    const banner = document.getElementById('desktop-update-banner');
    if (banner) {
      banner.remove();
    }
  }

  function checkForUpdates(silent = true) {
    return fetch('https://api.github.com/repos/developer88/desktop-mail-and-calendar/releases/latest', {
      headers: { 'Accept': 'application/vnd.github.v3+json' }
    })
      .then((res) => {
        if (!res.ok) throw new Error('Status ' + res.status);
        return res.json();
      })
      .then((data) => {
        const latestTag = (data && data.tag_name) || '';
        const latestVer = latestTag.replace(/^v/, '');
        const currentVer = getAppVersion();

        if (latestVer && isNewerVersion(latestVer, currentVer)) {
          const releaseUrl = data.html_url || ('https://github.com/developer88/desktop-mail-and-calendar/releases/tag/' + latestTag);
          activeUpdateInfo = { version: latestVer, tag: latestTag, url: releaseUrl };

          // Activate sleek titlebar update pill
          updateTitlebarPill(latestVer, releaseUrl);

          return { updateAvailable: true, version: latestVer, tag: latestTag, url: releaseUrl };
        } else {
          return { updateAvailable: false, version: currentVer };
        }
      })
      .catch((err) => {
        if (!silent) console.warn('[Update Check]', err);
        return { updateAvailable: false, error: err };
      });
  }

  function initAutoUpdateChecker() {
    try {
      if (window.self !== window.top || window.parent !== window || window.frameElement) return;
    } catch (_) {
      return;
    }

    if (typeof window !== 'undefined' && (window.__DESKTOP_SHELL_ONLY__ || window.__DESKTOP_DIALOG_MODE__) && window.__TAURI__ && window.__TAURI__.core) {
      window.__TAURI__.core.invoke('get_update_state')
        .then((st) => setUpdateState(st))
        .catch(() => {});
      return;
    }

    setTimeout(() => {
      checkForUpdates(true);
    }, 4000);

    setInterval(() => {
      checkForUpdates(true);
    }, 4 * 60 * 60 * 1000);
  }

  NS.getAppVersion = getAppVersion;
  NS.isNewerVersion = isNewerVersion;
  NS.updateTitlebarPill = updateTitlebarPill;
  NS.showUpdateBanner = showUpdateBanner;
  NS.dismissUpdateBanner = dismissUpdateBanner;
  NS.checkForUpdates = checkForUpdates;
  NS.initAutoUpdateChecker = initAutoUpdateChecker;
  NS.setUpdateState = setUpdateState;
  NS.triggerRestartToUpdate = triggerRestartToUpdate;
  NS.getActiveUpdateInfo = function() { return activeUpdateInfo; };
  NS.getActiveUpdateState = function() { return activeUpdateState; };
  NS.setActiveUpdateInfo = function(info) { activeUpdateInfo = info; };

  window.__desktop_ui = window.__desktop_ui || {};
  window.__desktop_ui.checkForUpdates = function(silent) { return checkForUpdates(silent); };
  window.__desktop_ui.setUpdateState = function(state) { setUpdateState(state); };
  window.__desktop_ui.showUpdateBanner = function(version, url) {
    const ver = version || '0.9.0';
    const targetUrl = url || ('https://github.com/developer88/desktop-mail-and-calendar/releases/tag/v' + ver);
    activeUpdateInfo = { version: ver, tag: 'v' + ver, url: targetUrl };
    updateTitlebarPill(ver, targetUrl);
    showUpdateBanner(ver, targetUrl);
  };
  window.__desktop_ui.dismissUpdateBanner = function() {
    dismissUpdateBanner(activeUpdateInfo ? activeUpdateInfo.version : null);
  };

  // Only run background auto-update polling in the main Shell WebView
  if (window.__DESKTOP_SHELL_ONLY__) {
    initAutoUpdateChecker();
  }
})(window.__desktop = window.__desktop || {});
