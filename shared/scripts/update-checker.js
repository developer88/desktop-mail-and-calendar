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

  function compareNaturalAscii(a, b) {
    const tokensA = a.match(/\d+|[^\d]+/g) || [];
    const tokensB = b.match(/\d+|[^\d]+/g) || [];
    for (let i = 0; i < Math.min(tokensA.length, tokensB.length); i++) {
      const ta = tokensA[i];
      const tb = tokensB[i];
      const isNumA = /^\d+$/.test(ta);
      const isNumB = /^\d+$/.test(tb);
      if (isNumA && isNumB) {
        const diff = parseInt(ta, 10) - parseInt(tb, 10);
        if (diff !== 0) return diff;
      } else if (ta !== tb) {
        return ta < tb ? -1 : 1;
      }
    }
    return tokensA.length - tokensB.length;
  }

  function comparePrerelease(idsA, idsB) {
    for (let i = 0; i < Math.min(idsA.length, idsB.length); i++) {
      const a = idsA[i];
      const b = idsB[i];
      const isNumA = /^\d+$/.test(a);
      const isNumB = /^\d+$/.test(b);
      if (isNumA && isNumB) {
        const diff = parseInt(a, 10) - parseInt(b, 10);
        if (diff !== 0) return diff;
      } else if (isNumA !== isNumB) {
        return isNumA ? -1 : 1;
      } else {
        const cmp = compareNaturalAscii(a, b);
        if (cmp !== 0) return cmp;
      }
    }
    return idsA.length - idsB.length;
  }

  function isNewerVersion(latest, current) {
    function parse(v) {
      const cleaned = String(v || '').trim().replace(/^v/i, '').split('+')[0];
      const dashIdx = cleaned.indexOf('-');
      const core = dashIdx === -1 ? cleaned : cleaned.slice(0, dashIdx);
      const pre = dashIdx === -1 ? '' : cleaned.slice(dashIdx + 1);
      return {
        core: core.split('.').map((n) => parseInt(n, 10) || 0),
        pre: pre ? pre.split('.') : null
      };
    }
    const p1 = parse(latest);
    const p2 = parse(current);
    for (let i = 0; i < Math.max(p1.core.length, p2.core.length); i++) {
      const num1 = p1.core[i] || 0;
      const num2 = p2.core[i] || 0;
      if (num1 > num2) return true;
      if (num1 < num2) return false;
    }
    if (!p1.pre && p2.pre) return true;
    if (p1.pre && !p2.pre) return false;
    if (!p1.pre && !p2.pre) return false;
    return comparePrerelease(p1.pre, p2.pre) > 0;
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
