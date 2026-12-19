const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync, execFile } = require('child_process');

function readSharedBuildMetadata() {
  const propsPath = path.resolve(__dirname, '..', 'winui', 'Directory.Build.props');
  const content = fs.readFileSync(propsPath, 'utf8');
  const companyMatch = content.match(/<Company>([^<]+)<\/Company>/);
  const copyrightMatch = content.match(/<Copyright>([^<]+)<\/Copyright>/);
  if (!companyMatch || !copyrightMatch) {
    throw new Error(`Missing <Company> or <Copyright> in ${propsPath}`);
  }
  return {
    company: companyMatch[1].trim(),
    copyright: copyrightMatch[1].trim(),
  };
}

const BUILD_METADATA = readSharedBuildMetadata();

function execFileAsync(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (stdout) process.stdout.write(stdout);
      if (stderr) process.stderr.write(stderr);
      if (err) reject(err);
      else resolve();
    });
  });
}

function getDotnetCommand() {
  return 'dotnet';
}

function getMakensisCommand() {
  const candidates = [
    'makensis.exe',
    'makensis',
    'C:\\Program Files (x86)\\NSIS\\makensis.exe',
    'C:\\Program Files\\NSIS\\makensis.exe'
  ];
  for (const cmd of candidates) {
    try {
      execFileSync(cmd, ['-VERSION'], { stdio: 'pipe' });
      return cmd;
    } catch (_) {}
  }
  return null;
}

function closeRunningApps(targetDir) {
  if (!targetDir) return;
  const normalizedDir = path.resolve(targetDir).replace(/\\+$/, '') + '\\';
  const escapedDir = normalizedDir.replace(/'/g, "''");
  const psCommand = [
    `$target = '${escapedDir}'`,
    `Get-Process -Name 'desktop-mail','desktop-calendar' -ErrorAction SilentlyContinue |`,
    `Where-Object { $_.Path -and $_.Path.StartsWith($target, [System.StringComparison]::OrdinalIgnoreCase) } |`,
    `ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }`
  ].join(' ');
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psCommand], { stdio: 'ignore' });
  } catch (_) {}
}

function calculateSha256(filePath) {
  const fileBuffer = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(fileBuffer).digest('hex');
}

function getGitCommit() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

async function publishApp(app, configuration, outDir) {
  const rootDir = path.resolve(__dirname, '..');
  const csprojPath = path.join(rootDir, app.csprojRelPath);
  const publishDir = path.join(outDir, app.folderName);

  if (fs.existsSync(publishDir)) {
    fs.rmSync(publishDir, { recursive: true, force: true });
  }
  fs.mkdirSync(publishDir, { recursive: true });

  const dotnet = getDotnetCommand();

  console.log(`[WinUI] Publishing ${app.appName} (${configuration}) -> ${path.relative(rootDir, publishDir)}/`);
  await execFileAsync(dotnet, [
    'publish',
    csprojPath,
    '-p:Platform=x64',
    '-c',
    configuration,
    '-r',
    'win-x64',
    '--no-self-contained',
    '-o',
    publishDir
  ]);

  const exePath = path.join(publishDir, app.binaryName);
  if (!fs.existsSync(exePath)) {
    throw new Error(`Published executable not found at ${exePath}`);
  }
  return publishDir;
}

function getProtocolSnippets(config) {
  if (config.appId === 'DesktopMail') {
    return {
      protocolRegistration: `
  ; Default Programs & URL Protocol Association for mailto:
  WriteRegStr HKCU "Software\\RegisteredApplications" "${config.appName}" "Software\\DesktopMail\\Capabilities"
  WriteRegStr HKCU "Software\\RegisteredApplications" "DesktopMail" "Software\\DesktopMail\\Capabilities"
  WriteRegStr HKCU "Software\\DesktopMail\\Capabilities" "ApplicationName" "${config.appName}"
  WriteRegStr HKCU "Software\\DesktopMail\\Capabilities" "ApplicationCompany" "${BUILD_METADATA.company}"
  WriteRegStr HKCU "Software\\DesktopMail\\Capabilities" "ApplicationDescription" "Independent Windows 11 Desktop Client for Mail"
  WriteRegStr HKCU "Software\\DesktopMail\\Capabilities" "ApplicationIcon" '"$INSTDIR\\${config.binaryName}",0'
  WriteRegStr HKCU "Software\\DesktopMail\\Capabilities\\URLAssociations" "mailto" "DesktopMail.Url.mailto"

  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}" "" "${config.appName}"
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}" "FriendlyAppName" "${config.appName}"
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}" "ApplicationName" "${config.appName}"
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}" "ApplicationCompany" "${BUILD_METADATA.company}"
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}" "AppUserModelId" "com.andrey.desktop-mail"
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}\\DefaultIcon" "" '"$INSTDIR\\${config.binaryName}",0'
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}\\SupportedProtocols\\mailto" "" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}\\shell\\open\\command" "" '"$INSTDIR\\${config.binaryName}" "%1"'
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}\\shell\\compose\\command" "" '"$INSTDIR\\${config.binaryName}" --compose'

  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${config.binaryName}" "" '"$INSTDIR\\${config.binaryName}"'
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${config.binaryName}" "Path" '"$INSTDIR"'

  WriteRegStr HKCU "Software\\Classes\\DesktopMail.Url.mailto" "" "URL:MailTo Protocol"
  WriteRegStr HKCU "Software\\Classes\\DesktopMail.Url.mailto" "URL Protocol" ""
  WriteRegStr HKCU "Software\\Classes\\DesktopMail.Url.mailto" "FriendlyTypeName" "URL:MailTo Protocol"
  WriteRegStr HKCU "Software\\Classes\\DesktopMail.Url.mailto" "AppUserModelId" "com.andrey.desktop-mail"
  WriteRegStr HKCU "Software\\Classes\\DesktopMail.Url.mailto\\Application" "ApplicationName" "${config.appName}"
  WriteRegStr HKCU "Software\\Classes\\DesktopMail.Url.mailto\\Application" "ApplicationCompany" "${BUILD_METADATA.company}"
  WriteRegStr HKCU "Software\\Classes\\DesktopMail.Url.mailto\\Application" "ApplicationDescription" "Independent Windows 11 Desktop Client for Mail"
  WriteRegStr HKCU "Software\\Classes\\DesktopMail.Url.mailto\\Application" "ApplicationIcon" '"$INSTDIR\\${config.binaryName}",0'
  WriteRegStr HKCU "Software\\Classes\\DesktopMail.Url.mailto\\Application" "AppUserModelId" "com.andrey.desktop-mail"
  WriteRegStr HKCU "Software\\Classes\\DesktopMail.Url.mailto\\DefaultIcon" "" '"$INSTDIR\\${config.binaryName}",0'
  WriteRegStr HKCU "Software\\Classes\\DesktopMail.Url.mailto\\shell\\open\\command" "" '"$INSTDIR\\${config.binaryName}" "%1"'

  WriteRegStr HKCU "Software\\Clients\\Mail\\Desktop Mail" "" "${config.appName}"
  WriteRegStr HKCU "Software\\Clients\\Mail\\Desktop Mail" "Capabilities" "Software\\DesktopMail\\Capabilities"
  WriteRegStr HKCU "Software\\Clients\\Mail\\Desktop Mail" "DLLPath" ""
  WriteRegStr HKCU "Software\\Clients\\Mail\\Desktop Mail\\DefaultIcon" "" '"$INSTDIR\\${config.binaryName}",0'
  WriteRegStr HKCU "Software\\Clients\\Mail\\Desktop Mail\\shell\\open\\command" "" '"$INSTDIR\\${config.binaryName}" "%1"'
  WriteRegStr HKCU "Software\\Clients\\Mail\\Desktop Mail\\shell\\compose\\command" "" '"$INSTDIR\\${config.binaryName}" --compose'
  WriteRegStr HKCU "Software\\Clients\\Mail\\Desktop Mail\\Protocols\\mailto\\shell\\open\\command" "" '"$INSTDIR\\${config.binaryName}" "%1"'

  WriteRegStr HKCU "Software\\Classes\\AppUserModelId\\com.andrey.desktop-mail" "DisplayName" "Desktop Mail"
  WriteRegDWORD HKCU "Software\\Classes\\AppUserModelId\\com.andrey.desktop-mail" "ShowInSettings" 1
  WriteRegStr HKCU "Software\\Classes\\AppUserModelId\\com.andrey.desktop-mail" "IconUri" "$INSTDIR\\app.png"
  WriteRegStr HKCU "Software\\Classes\\AppUserModelId\\com.andrey.desktop-mail" "IconPath" "$INSTDIR\\app.ico"
  WriteRegStr HKCU "Software\\Classes\\AppUserModelId\\com.andrey.desktop-mail" "IconBackgroundColor" "0"
`,
      protocolUnregistration: `
  DeleteRegValue HKCU "Software\\RegisteredApplications" "${config.appName}"
  DeleteRegValue HKCU "Software\\RegisteredApplications" "DesktopMail"
  DeleteRegKey HKCU "Software\\DesktopMail"
  DeleteRegKey HKCU "Software\\Classes\\Applications\\${config.binaryName}"
  DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${config.binaryName}"
  DeleteRegKey HKCU "Software\\Classes\\DesktopMail.Url.mailto"
  DeleteRegKey HKCU "Software\\Clients\\Mail\\Desktop Mail"
  DeleteRegKey HKCU "Software\\Classes\\AppUserModelId\\com.andrey.desktop-mail"
`
    };
  }

  return {
    protocolRegistration: `
  WriteRegStr HKCU "Software\\RegisteredApplications" "${config.appName}" "Software\\DesktopCalendar\\Capabilities"
  WriteRegStr HKCU "Software\\RegisteredApplications" "DesktopCalendar" "Software\\DesktopCalendar\\Capabilities"
  WriteRegStr HKCU "Software\\DesktopCalendar\\Capabilities" "ApplicationName" "${config.appName}"
  WriteRegStr HKCU "Software\\DesktopCalendar\\Capabilities" "ApplicationCompany" "${BUILD_METADATA.company}"
  WriteRegStr HKCU "Software\\DesktopCalendar\\Capabilities" "ApplicationDescription" "Independent Windows 11 Desktop Client for Calendar"
  WriteRegStr HKCU "Software\\DesktopCalendar\\Capabilities" "ApplicationIcon" '"$INSTDIR\\${config.binaryName}",0'
  WriteRegStr HKCU "Software\\DesktopCalendar\\Capabilities\\URLAssociations" "webcal" "DesktopCalendar.Url.webcal"
  WriteRegStr HKCU "Software\\DesktopCalendar\\Capabilities\\URLAssociations" "webcals" "DesktopCalendar.Url.webcal"
  WriteRegStr HKCU "Software\\DesktopCalendar\\Capabilities\\FileAssociations" ".ics" "DesktopCalendar.Assoc.ics"

  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}" "" "${config.appName}"
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}" "FriendlyAppName" "${config.appName}"
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}" "ApplicationName" "${config.appName}"
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}" "ApplicationCompany" "${BUILD_METADATA.company}"
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}" "AppUserModelId" "com.andrey.desktop-calendar"
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}\\DefaultIcon" "" '"$INSTDIR\\${config.binaryName}",0'
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}\\SupportedProtocols\\webcal" "" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}\\SupportedProtocols\\webcals" "" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${config.binaryName}\\shell\\open\\command" "" '"$INSTDIR\\${config.binaryName}" "%1"'

  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${config.binaryName}" "" '"$INSTDIR\\${config.binaryName}"'
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${config.binaryName}" "Path" '"$INSTDIR"'

  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Url.webcal" "" "URL:WebCal Protocol"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Url.webcal" "URL Protocol" ""
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Url.webcal" "FriendlyTypeName" "URL:WebCal Protocol"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Url.webcal" "AppUserModelId" "com.andrey.desktop-calendar"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Url.webcal\\Application" "ApplicationName" "${config.appName}"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Url.webcal\\Application" "ApplicationCompany" "${BUILD_METADATA.company}"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Url.webcal\\Application" "ApplicationDescription" "Independent Windows 11 Desktop Client for Calendar"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Url.webcal\\Application" "ApplicationIcon" '"$INSTDIR\\${config.binaryName}",0'
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Url.webcal\\Application" "AppUserModelId" "com.andrey.desktop-calendar"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Url.webcal\\DefaultIcon" "" '"$INSTDIR\\${config.binaryName}",0'
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Url.webcal\\shell\\open\\command" "" '"$INSTDIR\\${config.binaryName}" "%1"'

  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Assoc.ics" "" "iCalendar File"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Assoc.ics" "FriendlyTypeName" "iCalendar File"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Assoc.ics" "AppUserModelId" "com.andrey.desktop-calendar"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Assoc.ics\\Application" "ApplicationName" "${config.appName}"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Assoc.ics\\Application" "ApplicationCompany" "${BUILD_METADATA.company}"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Assoc.ics\\Application" "ApplicationDescription" "Independent Windows 11 Desktop Client for Calendar"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Assoc.ics\\Application" "ApplicationIcon" '"$INSTDIR\\${config.binaryName}",0'
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Assoc.ics\\Application" "AppUserModelId" "com.andrey.desktop-calendar"
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Assoc.ics\\DefaultIcon" "" '"$INSTDIR\\${config.binaryName}",0'
  WriteRegStr HKCU "Software\\Classes\\DesktopCalendar.Assoc.ics\\shell\\open\\command" "" '"$INSTDIR\\${config.binaryName}" "%1"'

  WriteRegStr HKCU "Software\\Classes\\.ics\\OpenWithProgids" "DesktopCalendar.Assoc.ics" ""

  WriteRegStr HKCU "Software\\Clients\\Calendar\\Desktop Calendar" "" "${config.appName}"
  WriteRegStr HKCU "Software\\Clients\\Calendar\\Desktop Calendar\\DefaultIcon" "" '"$INSTDIR\\${config.binaryName}",0'
  WriteRegStr HKCU "Software\\Clients\\Calendar\\Desktop Calendar\\shell\\open\\command" "" '"$INSTDIR\\${config.binaryName}" "%1"'

  WriteRegStr HKCU "Software\\Classes\\AppUserModelId\\com.andrey.desktop-calendar" "DisplayName" "Desktop Calendar"
  WriteRegDWORD HKCU "Software\\Classes\\AppUserModelId\\com.andrey.desktop-calendar" "ShowInSettings" 1
  WriteRegStr HKCU "Software\\Classes\\AppUserModelId\\com.andrey.desktop-calendar" "IconUri" "$INSTDIR\\app.png"
  WriteRegStr HKCU "Software\\Classes\\AppUserModelId\\com.andrey.desktop-calendar" "IconPath" "$INSTDIR\\app.ico"
  WriteRegStr HKCU "Software\\Classes\\AppUserModelId\\com.andrey.desktop-calendar" "IconBackgroundColor" "0"
`,
    protocolUnregistration: `
  DeleteRegValue HKCU "Software\\RegisteredApplications" "${config.appName}"
  DeleteRegValue HKCU "Software\\RegisteredApplications" "DesktopCalendar"
  DeleteRegKey HKCU "Software\\DesktopCalendar"
  DeleteRegKey HKCU "Software\\Classes\\Applications\\${config.binaryName}"
  DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${config.binaryName}"
  DeleteRegKey HKCU "Software\\Classes\\DesktopCalendar.Url.webcal"
  DeleteRegKey HKCU "Software\\Classes\\DesktopCalendar.Assoc.ics"
  DeleteRegValue HKCU "Software\\Classes\\.ics\\OpenWithProgids" "DesktopCalendar.Assoc.ics"
  DeleteRegKey HKCU "Software\\Clients\\Calendar\\Desktop Calendar"
  DeleteRegKey HKCU "Software\\Classes\\AppUserModelId\\com.andrey.desktop-calendar"
`
  };
}

async function buildInstaller(config, publishDir, outDir) {
  const rootDir = path.resolve(__dirname, '..');
  const makensis = getMakensisCommand();
  if (!makensis) {
    throw new Error('makensis not found in PATH or standard Program Files locations');
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const appVersion = pkg.version;
  const quadVersion = appVersion.split(/[-+]/)[0].split('.').concat(['0', '0', '0']).slice(0, 4).join('.');

  const tempNsiPath = path.join(rootDir, `installer-winui-${config.appId}.nsi`);
  const outInstallerPath = path.join(outDir, config.installerName);
  const iconPath = path.join(rootDir, config.iconRelPath);
  const pngPath = path.join(rootDir, config.pngRelPath);
  const wizardBmpPath = path.join(rootDir, config.wizardBmp);
  const disclaimerPath = path.join(rootDir, 'shared', 'installer', 'disclaimer.txt');
  const { protocolRegistration, protocolUnregistration } = getProtocolSnippets(config);

  const procBaseName = path.basename(config.binaryName, '.exe');
  const closeScopedInstancesNsis =
    'nsExec::Exec `"$SYSDIR\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NonInteractive -Command ' +
    '"$$dir = \'$INSTDIR\'.TrimEnd([char]92) + [char]92; ' +
    '$$procs = @(Get-Process -Name \'' + procBaseName + '\' -ErrorAction SilentlyContinue | ' +
    'Where-Object { $$_.Path -and $$_.Path.StartsWith($$dir, [System.StringComparison]::OrdinalIgnoreCase) }); ' +
    'foreach ($$p in $$procs) { [void]$$p.CloseMainWindow() }; ' +
    'if ($$procs.Count -gt 0) { Start-Sleep -Milliseconds 500 }; ' +
    'foreach ($$p in $$procs) { if (-not $$p.HasExited) { Stop-Process -Id $$p.Id -Force -ErrorAction SilentlyContinue } }"`';

  const nsiContent = `
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"

Unicode True
ManifestDPIAware true

Name "${config.appName}"
OutFile "${outInstallerPath}"
InstallDir "$LOCALAPPDATA\\Programs\\${config.installDirName}"
InstallDirRegKey HKCU "Software\\${config.appId}" "Install_Dir"
RequestExecutionLevel user

VIProductVersion "${quadVersion}"
VIFileVersion "${quadVersion}"
VIAddVersionKey "ProductName" "${config.appName}"
VIAddVersionKey "ProductVersion" "${appVersion}"
VIAddVersionKey "Comments" "${config.appName} Windows 11 Installer (WinUI 3)"
VIAddVersionKey "CompanyName" "${BUILD_METADATA.company}"
VIAddVersionKey "LegalCopyright" "${BUILD_METADATA.copyright}. MIT License."
VIAddVersionKey "FileDescription" "${config.appName} Setup"
VIAddVersionKey "FileVersion" "${quadVersion}"
VIAddVersionKey "OriginalFilename" "${config.installerName}"

!define MUI_ICON "${iconPath}"
!define MUI_UNICON "${iconPath}"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${wizardBmpPath}"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${wizardBmpPath}"
!define MUI_ABORTWARNING

!insertmacro MUI_PAGE_WELCOME
!define MUI_LICENSEPAGE_TEXT_TOP "Please review the legal disclaimer and license terms before installing ${config.appName}."
!define MUI_LICENSEPAGE_BUTTON "Agree"
!insertmacro MUI_PAGE_LICENSE "${disclaimerPath}"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\\${config.binaryName}"
!define MUI_FINISHPAGE_RUN_TEXT "Launch ${config.appName}"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

!insertmacro MUI_LANGUAGE "English"

Function .onInit
  InitPluginsDir

  ; Skip prerequisite UI prompts during silent auto-updates
  IfSilent skip_prereq_check 0
    Push $0
    Push $1
    Push $2
    Push $3
    Push $4

    StrCpy $2 ""
    StrCpy $3 "0"
    StrCpy $4 "0"

    ; Check .NET 8 Desktop Runtime (x64)
    nsExec::ExecToStack \`"$SYSDIR\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NonInteractive -Command "if (Get-ChildItem -Path (Join-Path $$env:ProgramFiles 'dotnet\\shared\\Microsoft.WindowsDesktop.App\\8.*') -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }"\`
    Pop $0
    Pop $1
    \${If} $0 != "0"
      StrCpy $3 "1"
      StrCpy $2 "$2$\\r$\\n- .NET 8 Desktop Runtime (x64)"
    \${EndIf}

    ; Check Windows App Runtime 1.8 (x64)
    nsExec::ExecToStack \`"$SYSDIR\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NonInteractive -Command "if (Get-AppxPackage -Name 'Microsoft.WindowsAppRuntime.1.8' -ErrorAction SilentlyContinue | Where-Object { $$_.Architecture -eq 'X64' }) { exit 0 } else { exit 1 }"\`
    Pop $0
    Pop $1
    \${If} $0 != "0"
      StrCpy $4 "1"
      StrCpy $2 "$2$\\r$\\n- Windows App Runtime 1.8 (x64)"
    \${EndIf}

    \${If} $2 != ""
      MessageBox MB_YESNOCANCEL|MB_ICONEXCLAMATION "${config.appName} requires the following missing runtime(s):$\\r$\\n$2$\\r$\\n$\\r$\\nOpen official Microsoft download page(s) now? (Click No to continue installing anyway, or Cancel to exit.)" IDYES open_prereq_downloads IDNO prereqs_ok
      Abort

      open_prereq_downloads:
      \${If} $3 == "1"
        ExecShell "open" "https://dotnet.microsoft.com/en-us/download/dotnet/8.0"
      \${EndIf}
      \${If} $4 == "1"
        ExecShell "open" "https://learn.microsoft.com/en-us/windows/apps/windows-app-sdk/downloads"
      \${EndIf}
      Abort
    \${EndIf}

    prereqs_ok:
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  skip_prereq_check:
FunctionEnd

Function un.onInit
  InitPluginsDir
FunctionEnd

Section "Install"
  DetailPrint "Closing running instances of ${config.appName}..."
  ${closeScopedInstancesNsis}
  Sleep 500

  SetOverwrite on
  SetOutPath "$INSTDIR"

  File /r "${path.join(publishDir, '*.*')}"
  File "/oname=app.ico" "${iconPath}"
  File "/oname=app.png" "${pngPath}"

  WriteUninstaller "$INSTDIR\\uninstall.exe"

  CreateDirectory "$SMPROGRAMS\\${config.appName}"
  CreateShortcut "$SMPROGRAMS\\${config.appName}\\${config.appName}.lnk" "$INSTDIR\\${config.binaryName}" "" "$INSTDIR\\app.ico" 0
  CreateShortcut "$SMPROGRAMS\\${config.appName}\\Uninstall.lnk" "$INSTDIR\\uninstall.exe" "" "$INSTDIR\\uninstall.exe" 0
  CreateShortcut "$DESKTOP\\${config.appName}.lnk" "$INSTDIR\\${config.binaryName}" "" "$INSTDIR\\app.ico" 0

  WriteRegStr HKCU "Software\\${config.appId}" "Install_Dir" "$INSTDIR"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${config.appId}" "DisplayName" "${config.appName}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${config.appId}" "UninstallString" '"$INSTDIR\\uninstall.exe"'
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${config.appId}" "DisplayIcon" '"$INSTDIR\\${config.binaryName}",0'
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${config.appId}" "DisplayVersion" "${appVersion}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${config.appId}" "Publisher" "${BUILD_METADATA.company}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${config.appId}" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${config.appId}" "NoModify" 1
  WriteRegDWORD HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${config.appId}" "NoRepair" 1

  ${protocolRegistration}

  \${GetParameters} \$R0
  ClearErrors
  \${GetOptions} \$R0 "/RELAUNCH" \$R1
  \${IfNot} \${Errors}
    Exec '"$INSTDIR\\${config.binaryName}"'
  \${EndIf}
SectionEnd

Section "Uninstall"
  DetailPrint "Closing running instances of ${config.appName}..."
  ${closeScopedInstancesNsis}
  Sleep 500

  Delete "$DESKTOP\\${config.appName}.lnk"
  Delete "$SMPROGRAMS\\${config.appName}\\${config.appName}.lnk"
  Delete "$SMPROGRAMS\\${config.appName}\\Uninstall.lnk"
  RMDir "$SMPROGRAMS\\${config.appName}"

  ; Safety check: never recursively delete a drive root or a directory missing app marker files
  StrLen $R9 "$INSTDIR"
  \${If} $R9 <= 3
    DetailPrint "Skipping recursive removal of unsafe install path: $INSTDIR"
    MessageBox MB_OK|MB_ICONEXCLAMATION "Uninstaller refused to recursively delete '$INSTDIR' because it appears to be a root directory." /SD IDOK
    Abort
  \${EndIf}
  \${IfNot} \${FileExists} "$INSTDIR\\${config.binaryName}"
    DetailPrint "Skipping recursive removal: marker file '${config.binaryName}' not found in $INSTDIR"
    MessageBox MB_OK|MB_ICONEXCLAMATION "Uninstaller refused to recursively delete '$INSTDIR' because '${config.binaryName}' was not found there." /SD IDOK
    Abort
  \${EndIf}
  RMDir /r "$INSTDIR"

  DeleteRegValue HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "${config.appId}"
  DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${config.appId}"
  DeleteRegKey HKCU "Software\\${config.appId}"

  ${protocolUnregistration}
SectionEnd
`;

  fs.writeFileSync(tempNsiPath, nsiContent);
  try {
    console.log(`[NSIS] Compiling WinUI 3 installer -> ${path.basename(outDir)}/${config.installerName}`);
    await execFileAsync(makensis, [tempNsiPath]);
  } finally {
    if (fs.existsSync(tempNsiPath)) {
      fs.unlinkSync(tempNsiPath);
    }
  }
}

async function main() {
  const isDebug = process.argv.includes('--debug');
  const configuration = isDebug ? 'Debug' : 'Release';
  const rootDir = path.resolve(__dirname, '..');
  const outDir = path.join(rootDir, isDebug ? 'dist-debug' : 'dist');
  fs.mkdirSync(outDir, { recursive: true });

  closeRunningApps(outDir);

  const apps = [
    {
      appId: 'DesktopMail',
      appName: 'Desktop Mail',
      installDirName: 'DesktopMail',
      folderName: 'desktop-mail',
      binaryName: 'desktop-mail.exe',
      installerName: 'desktop-mail-setup.exe',
      csprojRelPath: 'winui/DesktopMail/DesktopMail.csproj',
      iconRelPath: 'shared/icons/mail/icon.ico',
      pngRelPath: 'shared/icons/mail/512x512.png',
      wizardBmp: 'shared/installer/wizard_mail.bmp'
    },
    {
      appId: 'DesktopCalendar',
      appName: 'Desktop Calendar',
      installDirName: 'DesktopCalendar',
      folderName: 'desktop-calendar',
      binaryName: 'desktop-calendar.exe',
      installerName: 'desktop-calendar-setup.exe',
      csprojRelPath: 'winui/DesktopCalendar/DesktopCalendar.csproj',
      iconRelPath: 'shared/icons/calendar/icon.ico',
      pngRelPath: 'shared/icons/calendar/512x512.png',
      wizardBmp: 'shared/installer/wizard_cal.bmp'
    }
  ];

  const publishedDirs = {};
  for (const app of apps) {
    publishedDirs[app.appId] = await publishApp(app, configuration, outDir);
  }

  await Promise.all(apps.map((app) => buildInstaller(app, publishedDirs[app.appId], outDir)));

  const checksums = [];
  const artifacts = [];
  for (const app of apps) {
    const exeRel = `${app.folderName}/${app.binaryName}`;
    const exePath = path.join(outDir, exeRel);
    const exeSha = calculateSha256(exePath);
    const exeStats = fs.statSync(exePath);
    checksums.push(`${exeSha}  ${exeRel}`);
    artifacts.push({
      app: app.folderName,
      filename: exeRel,
      sizeBytes: exeStats.size,
      sha256: exeSha,
      isInstaller: false,
      releaseAsset: false
    });

    const installerPath = path.join(outDir, app.installerName);
    const sha256 = calculateSha256(installerPath);
    const stats = fs.statSync(installerPath);
    checksums.push(`${sha256}  ${app.installerName}`);
    artifacts.push({
      app: app.folderName,
      filename: app.installerName,
      sizeBytes: stats.size,
      sha256,
      isInstaller: true,
      releaseAsset: !isDebug
    });
  }

  fs.writeFileSync(path.join(outDir, 'SHA256SUMS.txt'), checksums.join('\n') + '\n');
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  fs.writeFileSync(
    path.join(outDir, 'release-manifest.json'),
    JSON.stringify(
      {
        version: isDebug ? `${pkg.version}-debug` : pkg.version,
        configuration,
        buildDate: new Date().toISOString(),
        gitCommit: getGitCommit(),
        artifacts
      },
      null,
      2
    ) + '\n'
  );

  console.log(`[WinUI] Staged apps + installers in ${path.relative(rootDir, outDir)}/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
