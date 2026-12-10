use crate::config::AppKind;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

pub const LATEST_RELEASE_API_URL: &str =
    "https://api.github.com/repos/developer88/desktop-mail-and-calendar/releases/latest";

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum UpdateStatus {
    #[default]
    Idle,
    Checking,
    Downloading,
    Ready,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateState {
    pub status: UpdateStatus,
    pub current_version: String,
    pub available_version: Option<String>,
    pub available_tag: Option<String>,
    pub release_url: Option<String>,
    pub installer_path: Option<String>,
    pub error: Option<String>,
}

impl UpdateState {
    pub fn idle(current_version: &str) -> Self {
        Self {
            status: UpdateStatus::Idle,
            current_version: current_version.to_string(),
            available_version: None,
            available_tag: None,
            release_url: None,
            installer_path: None,
            error: None,
        }
    }
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: Option<String>,
    html_url: Option<String>,
    #[serde(default)]
    assets: Vec<GitHubAsset>,
}

#[derive(Debug, Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
}

/// Returns the expected NSIS setup installer asset name for the given app kind.
pub fn expected_installer_filename(app_kind: AppKind) -> &'static str {
    match app_kind {
        AppKind::Mail => "desktop-mail-setup.exe",
        AppKind::Calendar => "desktop-calendar-setup.exe",
    }
}

/// Compares SemVer strings (e.g. "0.9.1" vs "0.9.0", "1.0.0" > "1.0.0-rc2" > "1.0.0-rc1"),
/// stripping any leading 'v' and ignoring `+build` metadata.
pub fn is_newer_version(latest: &str, current: &str) -> bool {
    let parse = |s: &str| -> (Vec<u64>, Option<Vec<String>>) {
        let trimmed = s.trim().trim_start_matches(['v', 'V']);
        let without_build = trimmed.split('+').next().unwrap_or("");
        let (core, pre) = match without_build.split_once('-') {
            Some((c, p)) if !p.is_empty() => (c, Some(p)),
            Some((c, _)) => (c, None),
            None => (without_build, None),
        };
        let core_nums = core
            .split('.')
            .map(|seg| seg.parse::<u64>().unwrap_or(0))
            .collect();
        let pre_ids = pre.map(|p| p.split('.').map(|id| id.to_string()).collect());
        (core_nums, pre_ids)
    };

    let (p1, pre1) = parse(latest);
    let (p2, pre2) = parse(current);
    let len = p1.len().max(p2.len());
    for i in 0..len {
        let a = *p1.get(i).unwrap_or(&0);
        let b = *p2.get(i).unwrap_or(&0);
        if a > b {
            return true;
        }
        if a < b {
            return false;
        }
    }

    match (pre1, pre2) {
        (None, Some(_)) => true,
        (Some(_), None) | (None, None) => false,
        (Some(ids1), Some(ids2)) => compare_prerelease(&ids1, &ids2) == std::cmp::Ordering::Greater,
    }
}

fn compare_prerelease(a: &[String], b: &[String]) -> std::cmp::Ordering {
    for (id1, id2) in a.iter().zip(b.iter()) {
        let ord = compare_prerelease_id(id1, id2);
        if ord != std::cmp::Ordering::Equal {
            return ord;
        }
    }
    a.len().cmp(&b.len())
}

fn compare_prerelease_id(a: &str, b: &str) -> std::cmp::Ordering {
    let a_num = a.parse::<u64>().ok();
    let b_num = b.parse::<u64>().ok();
    match (a_num, b_num) {
        (Some(n1), Some(n2)) => n1.cmp(&n2),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => compare_natural_ascii(a, b),
    }
}

fn compare_natural_ascii(a: &str, b: &str) -> std::cmp::Ordering {
    let mut i = 0usize;
    let mut j = 0usize;
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    while i < ab.len() && j < bb.len() {
        if ab[i].is_ascii_digit() && bb[j].is_ascii_digit() {
            let i_end = ab[i..]
                .iter()
                .position(|c| !c.is_ascii_digit())
                .map_or(ab.len(), |p| i + p);
            let j_end = bb[j..]
                .iter()
                .position(|c| !c.is_ascii_digit())
                .map_or(bb.len(), |p| j + p);
            let n1 = a[i..i_end].parse::<u64>().unwrap_or(0);
            let n2 = b[j..j_end].parse::<u64>().unwrap_or(0);
            let ord = n1.cmp(&n2);
            if ord != std::cmp::Ordering::Equal {
                return ord;
            }
            i = i_end;
            j = j_end;
        } else {
            let ord = ab[i].cmp(&bb[j]);
            if ord != std::cmp::Ordering::Equal {
                return ord;
            }
            i += 1;
            j += 1;
        }
    }
    ab.len().cmp(&bb.len())
}

/// Strictly validates that an update URL uses HTTPS and belongs to this repository's GitHub release hosts.
pub fn is_allowed_github_release_url(url_str: &str) -> bool {
    let Ok(parsed) = url::Url::parse(url_str.trim()) else {
        return false;
    };
    if parsed.scheme() != "https" || !parsed.username().is_empty() || parsed.password().is_some() {
        return false;
    }
    if parsed.port().is_some() {
        return false;
    }
    let Some(host) = parsed.host_str().map(|h| h.to_ascii_lowercase()) else {
        return false;
    };
    let path = parsed.path();
    match host.as_str() {
        "github.com" => path.starts_with("/developer88/desktop-mail-and-calendar/releases/"),
        "api.github.com" => {
            path.starts_with("/repos/developer88/desktop-mail-and-calendar/releases")
        }
        "objects.githubusercontent.com" | "release-assets.githubusercontent.com" => {
            !path.is_empty() && path != "/"
        }
        _ => false,
    }
}

/// Parses a `SHA256SUMS.txt` manifest and returns the 64-char lowercase hex digest for `target_filename`.
pub fn parse_sha256_sums(content: &str, target_filename: &str) -> Option<String> {
    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut parts = line.split_whitespace();
        let Some(hash) = parts.next() else {
            continue;
        };
        let Some(name_part) = parts.next() else {
            continue;
        };
        let clean_name = name_part.trim_start_matches('*').trim_start_matches("./");
        if clean_name == target_filename
            && hash.len() == 64
            && hash.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

/// Computes the SHA-256 hex digest of a file on disk.
pub fn compute_file_sha256(path: &Path) -> Result<String, String> {
    let mut file =
        fs::File::open(path).map_err(|e| format!("Failed to open file for hashing: {}", e))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| format!("Failed to read file for hashing: {}", e))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = hasher.finalize();
    Ok(digest.iter().map(|b| format!("{:02x}", b)).collect())
}

/// Verifies a file's SHA-256 digest against an expected 64-char hex string.
pub fn verify_file_sha256(path: &Path, expected_hex: &str) -> Result<(), String> {
    let actual = compute_file_sha256(path)?;
    let expected = expected_hex.trim().to_ascii_lowercase();
    if actual != expected {
        return Err(format!(
            "SHA-256 mismatch: expected {}, got {}",
            expected, actual
        ));
    }
    Ok(())
}

/// Checks that a file begins with the Windows PE `MZ` magic bytes and is non-trivial in size.
pub fn has_pe_mz_header(path: &Path) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if meta.len() < 1024 {
        return false;
    }
    let Ok(mut file) = fs::File::open(path) else {
        return false;
    };
    let mut magic = [0u8; 2];
    file.read_exact(&mut magic).is_ok() && magic == [0x4D, 0x5A]
}

/// Returns the per-app local staging directory for downloaded update installers.
pub fn updates_staging_dir(app_id: &str) -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    let safe_app_id: String = app_id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    base.join(safe_app_id).join("updates")
}

/// Builds a safe versioned installer filename inside `staging_dir`.
pub fn staged_installer_path(staging_dir: &Path, app_kind: AppKind, version: &str) -> PathBuf {
    let stem = match app_kind {
        AppKind::Mail => "desktop-mail-setup",
        AppKind::Calendar => "desktop-calendar-setup",
    };
    let safe_ver: String = version
        .trim()
        .trim_start_matches(['v', 'V'])
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '_')
        .collect();
    let ver_part = if safe_ver.is_empty() {
        "latest"
    } else {
        safe_ver.as_str()
    };
    staging_dir.join(format!("{}-v{}.exe", stem, ver_part))
}

/// Removes stale installers and partial downloads from `staging_dir`, preserving `keep_path` if specified.
pub fn cleanup_old_staged_installers(staging_dir: &Path, keep_path: Option<&Path>) {
    let Ok(entries) = fs::read_dir(staging_dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if let Some(keep) = keep_path {
            if path == keep {
                continue;
            }
        }
        if path.is_file() {
            let _ = fs::remove_file(path);
        }
    }
}

fn curl_fetch_to_file(url_str: &str, dest: &Path, max_time_secs: u32) -> Result<(), String> {
    if !is_allowed_github_release_url(url_str) {
        return Err(format!("Blocked untrusted update URL: {}", url_str));
    }
    let timeout_str = max_time_secs.to_string();
    let dest_str = dest.to_string_lossy().to_string();
    let args = [
        "-fsSL",
        "--proto",
        "=https",
        "--tlsv1.2",
        "--max-redirs",
        "5",
        "--max-time",
        &timeout_str,
        "-H",
        "Accept: application/vnd.github.v3+json",
        "-H",
        "User-Agent: DesktopMailAndCalendar-Updater",
        "-o",
        &dest_str,
        "--",
        url_str,
    ];

    #[cfg(target_os = "windows")]
    let output = {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        std::process::Command::new("curl.exe")
            .args(args)
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to invoke curl.exe: {}", e))?
    };

    #[cfg(not(target_os = "windows"))]
    let output = std::process::Command::new("curl")
        .args(args)
        .output()
        .map_err(|e| format!("Failed to invoke curl: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "Download failed ({}): {}",
            output.status,
            stderr.trim()
        ));
    }
    Ok(())
}

fn curl_fetch_text(url_str: &str, max_time_secs: u32) -> Result<String, String> {
    if !is_allowed_github_release_url(url_str) {
        return Err(format!("Blocked untrusted update URL: {}", url_str));
    }
    let timeout_str = max_time_secs.to_string();
    let args = [
        "-fsSL",
        "--proto",
        "=https",
        "--tlsv1.2",
        "--max-redirs",
        "5",
        "--max-time",
        &timeout_str,
        "-H",
        "Accept: application/vnd.github.v3+json",
        "-H",
        "User-Agent: DesktopMailAndCalendar-Updater",
        "--",
        url_str,
    ];

    #[cfg(target_os = "windows")]
    let output = {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        std::process::Command::new("curl.exe")
            .args(args)
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to invoke curl.exe: {}", e))?
    };

    #[cfg(not(target_os = "windows"))]
    let output = std::process::Command::new("curl")
        .args(args)
        .output()
        .map_err(|e| format!("Failed to invoke curl: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "Request failed ({}): {}",
            output.status,
            stderr.trim()
        ));
    }
    String::from_utf8(output.stdout).map_err(|e| format!("Invalid UTF-8 response: {}", e))
}

/// Checks GitHub Releases for a newer version, downloads the NSIS setup installer in the background,
/// verifies its SHA-256 digest against `SHA256SUMS.txt` and PE header, and stages it for "Restart to update".
pub fn check_and_stage_update<F>(
    app_kind: AppKind,
    current_version: &str,
    app_id: &str,
    mut on_progress: F,
) -> Result<UpdateState, String>
where
    F: FnMut(UpdateState),
{
    let mut state = UpdateState::idle(current_version);
    state.status = UpdateStatus::Checking;
    on_progress(state.clone());

    let release_json = curl_fetch_text(LATEST_RELEASE_API_URL, 15)?;
    let release: GitHubRelease = serde_json::from_str(&release_json)
        .map_err(|e| format!("Failed to parse release JSON: {}", e))?;

    let latest_tag = release.tag_name.unwrap_or_default();
    let latest_ver = latest_tag.trim().trim_start_matches(['v', 'V']).to_string();
    if latest_ver.is_empty() || !is_newer_version(&latest_ver, current_version) {
        return Ok(UpdateState::idle(current_version));
    }

    let release_url = release
        .html_url
        .filter(|u| is_allowed_github_release_url(u))
        .unwrap_or_else(|| {
            format!(
                "https://github.com/developer88/desktop-mail-and-calendar/releases/tag/{}",
                latest_tag
            )
        });

    let installer_name = expected_installer_filename(app_kind);
    let installer_asset = release
        .assets
        .iter()
        .find(|a| a.name == installer_name)
        .ok_or_else(|| format!("Release {} is missing {}", latest_tag, installer_name))?;
    let sums_asset = release
        .assets
        .iter()
        .find(|a| a.name == "SHA256SUMS.txt")
        .ok_or_else(|| format!("Release {} is missing SHA256SUMS.txt", latest_tag))?;

    if !is_allowed_github_release_url(&installer_asset.browser_download_url)
        || !is_allowed_github_release_url(&sums_asset.browser_download_url)
    {
        return Err("Release asset URL failed security allowlist check".to_string());
    }

    let sums_text = curl_fetch_text(&sums_asset.browser_download_url, 15)?;
    let expected_sha256 = parse_sha256_sums(&sums_text, installer_name).ok_or_else(|| {
        format!(
            "SHA256SUMS.txt does not contain entry for {}",
            installer_name
        )
    })?;

    let staging_dir = updates_staging_dir(app_id);
    fs::create_dir_all(&staging_dir)
        .map_err(|e| format!("Failed to create updates directory: {}", e))?;

    let final_path = staged_installer_path(&staging_dir, app_kind, &latest_ver);

    // If already downloaded & verified from an earlier check, reuse it immediately
    if final_path.exists()
        && has_pe_mz_header(&final_path)
        && verify_file_sha256(&final_path, &expected_sha256).is_ok()
    {
        cleanup_old_staged_installers(&staging_dir, Some(&final_path));
        return Ok(UpdateState {
            status: UpdateStatus::Ready,
            current_version: current_version.to_string(),
            available_version: Some(latest_ver),
            available_tag: Some(latest_tag),
            release_url: Some(release_url),
            installer_path: Some(final_path.to_string_lossy().to_string()),
            error: None,
        });
    }

    state.status = UpdateStatus::Downloading;
    state.available_version = Some(latest_ver.clone());
    state.available_tag = Some(latest_tag.clone());
    state.release_url = Some(release_url.clone());
    on_progress(state);

    let part_path = final_path.with_extension("exe.part");
    if part_path.exists() {
        let _ = fs::remove_file(&part_path);
    }

    curl_fetch_to_file(&installer_asset.browser_download_url, &part_path, 180)?;

    if !has_pe_mz_header(&part_path) {
        let _ = fs::remove_file(&part_path);
        return Err("Downloaded installer failed PE executable header check".to_string());
    }
    if let Err(e) = verify_file_sha256(&part_path, &expected_sha256) {
        let _ = fs::remove_file(&part_path);
        return Err(e);
    }

    if final_path.exists() {
        let _ = fs::remove_file(&final_path);
    }
    fs::rename(&part_path, &final_path)
        .map_err(|e| format!("Failed to finalize staged installer: {}", e))?;
    cleanup_old_staged_installers(&staging_dir, Some(&final_path));

    Ok(UpdateState {
        status: UpdateStatus::Ready,
        current_version: current_version.to_string(),
        available_version: Some(latest_ver),
        available_tag: Some(latest_tag),
        release_url: Some(release_url),
        installer_path: Some(final_path.to_string_lossy().to_string()),
        error: None,
    })
}

/// Validates that `installer_path` is a verified `.exe` inside `staging_dir` and launches it silently
/// with `/S /RELAUNCH` so updates apply invisibly and relaunch the updated application.
pub fn launch_staged_installer_in_dir(
    installer_path: &Path,
    staging_dir: &Path,
) -> Result<(), String> {
    let canon_dir =
        fs::canonicalize(staging_dir).map_err(|e| format!("Invalid staging directory: {}", e))?;
    let canon_installer = fs::canonicalize(installer_path)
        .map_err(|e| format!("Staged installer not found: {}", e))?;

    if !canon_installer.starts_with(&canon_dir) {
        return Err("Refusing to launch installer outside staging directory".to_string());
    }
    let is_exe = canon_installer
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("exe"))
        .unwrap_or(false);
    if !is_exe || !has_pe_mz_header(&canon_installer) {
        return Err("Staged installer is not a valid Windows executable".to_string());
    }

    std::process::Command::new(&canon_installer)
        .args(["/S", "/RELAUNCH"])
        .spawn()
        .map_err(|e| format!("Failed to launch installer: {}", e))?;
    Ok(())
}

/// Launches the staged installer from the app's updates directory so the user can accept terms and update.
pub fn launch_staged_installer(app_id: &str, installer_path: &Path) -> Result<(), String> {
    let staging_dir = updates_staging_dir(app_id);
    launch_staged_installer_in_dir(installer_path, &staging_dir)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn test_is_newer_version() {
        assert!(is_newer_version("0.9.1", "0.9.0"));
        assert!(is_newer_version("v1.0.0", "0.9.9"));
        assert!(is_newer_version("0.10.0", "0.9.5"));
        assert!(!is_newer_version("0.9.0", "0.9.0"));
        assert!(!is_newer_version("v0.8.9", "0.9.0"));
        assert!(!is_newer_version("", "0.9.0"));

        // Pre-release SemVer ordering
        assert!(is_newer_version("1.0.0-rc2", "1.0.0-rc1"));
        assert!(is_newer_version("v1.0.0-rc10", "1.0.0-rc2"));
        assert!(is_newer_version("1.0.0", "1.0.0-rc1"));
        assert!(is_newer_version("1.0.0", "1.0.0-rc2"));
        assert!(is_newer_version("1.0.1", "1.0.0-rc1"));
        assert!(is_newer_version("1.0.1", "1.0.0-rc2"));
        assert!(is_newer_version("1.0.0-rc.2", "1.0.0-rc.1"));
        assert!(is_newer_version("1.0.0-rc.1", "1.0.0-beta.9"));
        assert!(!is_newer_version("1.0.0-rc1", "1.0.0-rc2"));
        assert!(!is_newer_version("1.0.0-rc2", "1.0.0-rc2"));
        assert!(!is_newer_version("1.0.0-rc2", "1.0.0"));
        assert!(!is_newer_version("1.0.0+build2", "1.0.0+build1"));
    }

    #[test]
    fn test_expected_installer_filename() {
        assert_eq!(
            expected_installer_filename(AppKind::Mail),
            "desktop-mail-setup.exe"
        );
        assert_eq!(
            expected_installer_filename(AppKind::Calendar),
            "desktop-calendar-setup.exe"
        );
    }

    #[test]
    fn test_is_allowed_github_release_url() {
        assert!(is_allowed_github_release_url(
            "https://api.github.com/repos/developer88/desktop-mail-and-calendar/releases/latest"
        ));
        assert!(is_allowed_github_release_url(
            "https://github.com/developer88/desktop-mail-and-calendar/releases/download/0.9.1/desktop-mail-setup.exe"
        ));
        assert!(is_allowed_github_release_url(
            "https://objects.githubusercontent.com/github-production-release-asset-2e65be/123"
        ));
        assert!(!is_allowed_github_release_url(
            "http://github.com/developer88/desktop-mail-and-calendar/releases/latest"
        ));
        assert!(!is_allowed_github_release_url(
            "https://github.com/evil/repo/releases/download/1.0/x.exe"
        ));
        assert!(!is_allowed_github_release_url(
            "https://user:pass@github.com/developer88/desktop-mail-and-calendar/releases/latest"
        ));
        assert!(!is_allowed_github_release_url("https://evil.com/setup.exe"));
    }

    #[test]
    fn test_parse_sha256_sums() {
        let sample = "\
a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2  desktop-mail-setup.exe\n\
FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF *./desktop-calendar-setup.exe\n";
        assert_eq!(
            parse_sha256_sums(sample, "desktop-mail-setup.exe").as_deref(),
            Some("a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2")
        );
        assert_eq!(
            parse_sha256_sums(sample, "desktop-calendar-setup.exe").as_deref(),
            Some("ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff")
        );
        assert_eq!(parse_sha256_sums(sample, "other.exe"), None);
    }

    #[test]
    fn test_verify_file_sha256_and_mz_header() {
        let temp_dir = std::env::temp_dir().join("desktop_apps_updater_test");
        let _ = fs::remove_dir_all(&temp_dir);
        fs::create_dir_all(&temp_dir).unwrap();

        let file_path = temp_dir.join("test-setup.exe");
        let mut payload = vec![0x4D, 0x5A]; // MZ
        payload.resize(2048, 0x41);
        fs::File::create(&file_path)
            .unwrap()
            .write_all(&payload)
            .unwrap();

        assert!(has_pe_mz_header(&file_path));
        let digest = compute_file_sha256(&file_path).unwrap();
        assert_eq!(digest.len(), 64);
        assert!(verify_file_sha256(&file_path, &digest).is_ok());
        assert!(verify_file_sha256(&file_path, &"0".repeat(64)).is_err());

        // Non-MZ file must fail PE check
        let bad_path = temp_dir.join("bad.exe");
        fs::write(&bad_path, vec![0x00; 2048]).unwrap();
        assert!(!has_pe_mz_header(&bad_path));

        // Path traversal containment check
        let outside_path = std::env::temp_dir().join("outside.exe");
        fs::write(&outside_path, &payload).unwrap();
        let err = launch_staged_installer_in_dir(&outside_path, &temp_dir).unwrap_err();
        assert!(err.contains("outside staging directory"));

        let _ = fs::remove_file(&outside_path);
        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_staged_installer_path_sanitizes_version() {
        let dir = PathBuf::from("C:/temp/updates");
        let p = staged_installer_path(&dir, AppKind::Mail, "v../0.9.1");
        assert_eq!(p, dir.join("desktop-mail-setup-v..0.9.1.exe"));
        let p2 = staged_installer_path(&dir, AppKind::Calendar, "v0.9.1");
        assert_eq!(p2, dir.join("desktop-calendar-setup-v0.9.1.exe"));
        let p3 = staged_installer_path(&dir, AppKind::Mail, "");
        assert_eq!(p3, dir.join("desktop-mail-setup-vlatest.exe"));
    }

    #[test]
    fn test_cleanup_old_staged_installers_and_small_mz_check() {
        let temp_dir = std::env::temp_dir().join("desktop_apps_updater_cleanup_test");
        let _ = fs::remove_dir_all(&temp_dir);
        fs::create_dir_all(&temp_dir).unwrap();

        let keep = temp_dir.join("desktop-mail-setup-v0.9.2.exe");
        let stale_exe = temp_dir.join("desktop-mail-setup-v0.9.1.exe");
        let stale_part = temp_dir.join("desktop-mail-setup-v0.9.2.exe.part");
        let tiny_mz = temp_dir.join("tiny.exe");

        fs::write(&keep, vec![0x4D, 0x5A]).unwrap();
        fs::write(&stale_exe, vec![0x4D, 0x5A]).unwrap();
        fs::write(&stale_part, vec![0x4D, 0x5A]).unwrap();
        fs::write(&tiny_mz, vec![0x4D, 0x5A]).unwrap();

        assert!(!has_pe_mz_header(&tiny_mz));

        cleanup_old_staged_installers(&temp_dir, Some(&keep));
        assert!(keep.exists(), "kept installer must remain");
        assert!(!stale_exe.exists(), "stale installer must be removed");
        assert!(!stale_part.exists(), "stale .part file must be removed");
        assert!(!tiny_mz.exists(), "other stale files must be removed");

        let _ = fs::remove_dir_all(&temp_dir);
    }
}
