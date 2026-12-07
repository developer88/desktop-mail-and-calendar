/**
 * Automatically calculates the current day of the month (1-31)
 * and reports it to Rust so native Win32 GDI+ renders today's real date
 * onto the Desktop Calendar window icon.
 */
(function initCalendarDateObserver() {
  try {
    if (window.top !== window.self) return;
  } catch (_) {
    return;
  }

  let lastReportedDay = -1;

  function updateCalendarDate() {
    const currentDay = new Date().getDate();
    if (currentDay === lastReportedDay) return;
    lastReportedDay = currentDay;

    try {
      if (window.__TAURI__ && window.__TAURI__.core) {
        window.__TAURI__.core.invoke('update_calendar_date_icon', {
          day: currentDay
        }).catch(() => {});
      }
    } catch (_) {}
  }

  updateCalendarDate();

  // Check periodically (every 60s) for date change across midnight
  setInterval(updateCalendarDate, 60000);
})();
