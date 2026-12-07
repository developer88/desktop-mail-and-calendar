/**
 * Background GitHub release update checker & titlebar update pill controller.
 */
(function(NS) {
  if (NS.__updateCheckerLoaded) return;
  NS.__updateCheckerLoaded = true;

  const isCalendar = NS.isCalendar;
  const createSvgIcon = NS.createSvgIcon;

  // Application Version & Update Management
  const currentVer = '0.9.0';

  function getAppVersion() {
    return (typeof window !== 'undefined' && window.APP_VERSION) || currentVer;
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

  function updateTitlebarPill(version, releaseUrl) {
    activeUpdateInfo = { version, url: releaseUrl };
    let pill = document.getElementById('desktop-caption-update-pill');
    if (pill) {
      pill.style.display = 'inline-flex';
      pill.title = 'Update available (v' + version + ')';
    }
  }

  function showUpdateBanner(version, releaseUrl) {
    updateTitlebarPill(version, releaseUrl);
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
  NS.getActiveUpdateInfo = function() { return activeUpdateInfo; };
  NS.setActiveUpdateInfo = function(info) { activeUpdateInfo = info; };

  window.__desktop_ui = window.__desktop_ui || {};
  window.__desktop_ui.checkForUpdates = function(silent) { return checkForUpdates(silent); };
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
