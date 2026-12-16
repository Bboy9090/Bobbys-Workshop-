param([Parameter(Mandatory=$true)][string]$MsiPath,[Parameter(Mandatory=$true)][string]$NsisPath,[Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS -or $env:RUNNER_OS -ne 'Windows') { throw 'Disposable Windows CI runner required' }
$msiCopy = Join-Path $OutputDirectory 'msi-copy'
$nsisCopy = Join-Path $OutputDirectory 'nsis-copy'
if ((Test-Path $msiCopy) -or (Test-Path $nsisCopy)) { throw 'Installer copy destinations must be new' }
New-Item -ItemType Directory -Path $msiCopy | Out-Null
$msi = Start-Process msiexec.exe -ArgumentList @('/a', ('"'+$MsiPath+'"'),'/qn',('TARGETDIR="'+$msiCopy+'"'),'/L*v',('"'+(Join-Path $OutputDirectory 'msi-extract.log')+'"')) -Wait -PassThru
if ($msi.ExitCode -ne 0) { throw "MSI extraction failed: $($msi.ExitCode)" }
$msiExecutables = @(Get-ChildItem $msiCopy -Filter bobfwtools.exe -File -Recurse)
if ($msiExecutables.Count -ne 1) { throw 'Expected one MSI-copied application' }
$installer = Start-Process -FilePath $NsisPath -ArgumentList @('/S',('/D='+$nsisCopy)) -PassThru
if (-not $installer.WaitForExit(120000)) { throw 'NSIS installation exceeded deadline' }
if ($installer.ExitCode -ne 0) { throw "NSIS installation failed: $($installer.ExitCode)" }
$executable = Join-Path $nsisCopy 'bobfwtools.exe'
if (-not (Test-Path $executable -PathType Leaf)) { throw 'NSIS-copied application missing' }
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$watchedNames = @('cmd','powershell','pwsh','conhost','WindowsTerminal','adb','fastboot','pnputil','heimdall')
$baselinePids = @{}
Get-Process -ErrorAction SilentlyContinue | ForEach-Object { $baselinePids[$_.Id] = $true }
$visibleConsoleWindows = New-Object System.Collections.Generic.List[object]
$seenConsoleKeys = @{}

function Sample-VisibleConsoleWindows([string]$Phase) {
  foreach ($proc in (Get-Process -ErrorAction SilentlyContinue)) {
    if ($baselinePids.ContainsKey($proc.Id)) { continue }
    if (($watchedNames -contains $proc.ProcessName) -and ($proc.MainWindowHandle -ne 0)) {
      $key = "$($proc.Id):$($proc.MainWindowHandle)"
      if (-not $seenConsoleKeys.ContainsKey($key)) {
        $seenConsoleKeys[$key] = $true
        $cim = Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.Id)" -ErrorAction SilentlyContinue
        $parentName = $null
        if ($cim -and $cim.ParentProcessId) {
          $parentProc = Get-Process -Id $cim.ParentProcessId -ErrorAction SilentlyContinue
          $parentName = $parentProc.ProcessName
        }
        $visibleConsoleWindows.Add(@{
          phase = $Phase
          pid = $proc.Id
          processName = $proc.ProcessName
          windowTitle = $proc.MainWindowTitle
          parentPid = if ($cim) { $cim.ParentProcessId } else { $null }
          parentName = $parentName
        })
      }
    }
  }
}

$app = Start-Process -FilePath $executable -PassThru
$idleSecondsObserved = 0
$quietLaunchPassed = $false
$leftoverHelpers = @()
$phasesMonitored = @('launch','device-detection-polling','idle-120s','quit')
try {
  $deadline = [DateTime]::UtcNow.AddSeconds(60)
  $names = @()
  $webViewObserved = $false
  while ([DateTime]::UtcNow -lt $deadline) {
    Sample-VisibleConsoleWindows 'launch'
    if ($app.HasExited) { throw "Native app exited early: $($app.ExitCode)" }
    $app.Refresh()
    if ($app.MainWindowHandle -ne 0) {
      $window = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
      $elements = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
      $names = @($elements | ForEach-Object { $_.Current.Name } | Where-Object { $_ })
      $webViewObserved = @($names | Where-Object { $_ -like '*Web content' }).Count -gt 0
      if ($webViewObserved -and $app.MainWindowTitle -like 'BobFWTools*') { break }
    }
    Start-Sleep -Milliseconds 500
  }
  $capturedTitle = $app.MainWindowTitle

  # Monitor continuously for 120s idle + 5s device-detection polling: zero visible CMD/PowerShell/helper windows and zero early exits.
  $idleStart = [DateTime]::UtcNow
  $idleDeadline = $idleStart.AddSeconds(120)
  while ([DateTime]::UtcNow -lt $idleDeadline) {
    if ($app.HasExited) { throw "Native app exited during 2-minute idle: $($app.ExitCode)" }
    Sample-VisibleConsoleWindows 'device-detection-polling-and-idle'
    Start-Sleep -Milliseconds 500
  }
  $idleSecondsObserved = [Math]::Round(([DateTime]::UtcNow - $idleStart).TotalSeconds, 1)

  # Quit cleanly and verify zero leftover app/helper processes.
  Sample-VisibleConsoleWindows 'quit'
  if (-not $app.HasExited) {
    $null = $app.CloseMainWindow()
    if (-not $app.WaitForExit(10000)) {
      Stop-Process -Id $app.Id -Force
      throw 'BobFWTools main window did not exit cleanly within 10s'
    }
  }
  Start-Sleep -Seconds 2
  Sample-VisibleConsoleWindows 'post-quit'
  $leftoverHelpers = @(
    Get-Process -ErrorAction SilentlyContinue | Where-Object {
      (-not $baselinePids.ContainsKey($_.Id)) -and (($_.ProcessName -eq 'bobfwtools') -or ($watchedNames -contains $_.ProcessName))
    } | ForEach-Object {
      $cim = Get-CimInstance Win32_Process -Filter "ProcessId=$($_.Id)" -ErrorAction SilentlyContinue
      @{ pid = $_.Id; processName = $_.ProcessName; parentPid = if ($cim) { $cim.ParentProcessId } else { $null } }
    }
  )

  # Hosted WebView2 currently exposes the native window + web-content boundary
  # through UIAutomation, but not the rendered DOM descendants. Do not invent a
  # completed device scan from an inaccessible subtree. Record that separately
  # and keep public release/device authority false.
  $scanComplete = $names -contains 'Device checks complete'
  $hostStorageAsPhone = ($names -contains 'Connected phones') -or ($names -contains 'MTP connection observed')
  $titleObserved = $capturedTitle -like 'BobFWTools*'
  $quietLaunchPassed = ($idleSecondsObserved -ge 120) -and ($visibleConsoleWindows.Count -eq 0) -and ($leftoverHelpers.Count -eq 0)
  $passed = $titleObserved -and $webViewObserved -and (-not $hostStorageAsPhone) -and $quietLaunchPassed
  $receipt = @{
    status=$(if($passed){'PASS'}else{'FAIL'})
    observedAt=[DateTime]::UtcNow.ToString('o')
    scope='Windows CI native WebView2 GUI, 2-minute idle quiet launch, and isolated installer copies'
    title=$capturedTitle
    navigationNames=$names
    nativeWebViewObserved=$webViewObserved
    deviceScanComplete=$scanComplete
    noPhoneOnDisposableRunner=(-not $hostStorageAsPhone)
    idleSecondsObserved=$idleSecondsObserved
    phasesMonitored=$phasesMonitored
    visibleConsoleWindows=@($visibleConsoleWindows.ToArray())
    leftoverHelpers=$leftoverHelpers
    quietLaunchPassed=$quietLaunchPassed
    hardwareQualified=$false
    releaseQualified=$false
    executionAuthorized=$false
    executables=@(@{location='msi-copy';path=$msiExecutables[0].FullName},@{location='nsis-copy';path=$executable})
  }
  $receipt | ConvertTo-Json -Depth 8 | Set-Content -Encoding utf8 (Join-Path $OutputDirectory 'native-smoke.json')
  Write-Output ('NATIVE_GUI_EVIDENCE ' + ($receipt | ConvertTo-Json -Depth 8 -Compress))
  if (-not $passed) { throw 'Native WebView2 launch/quiet-idle/leftover-helper check failed or host storage was exposed as a phone' }
} finally {
  if (-not $app.HasExited) {
    $null = $app.CloseMainWindow()
    if (-not $app.WaitForExit(10000)) { Stop-Process -Id $app.Id }
  }
}
