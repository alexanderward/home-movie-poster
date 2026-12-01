# Requires -Version 5.1
[CmdletBinding()]
param(
    [switch]$Install,
    [string]$MakePath,
    [ValidateRange(1, 3600)]
    [int]$TimeoutSeconds = 300
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$taskName = 'Frame - Start at sign-in'

function Test-DockerEngine {
    param([string]$DockerPath, [int]$WaitMilliseconds)

    $probe = [System.Diagnostics.Process]::new()
    $probe.StartInfo.FileName = $DockerPath
    $probe.StartInfo.Arguments = 'info --format "{{.OSType}}"'
    $probe.StartInfo.UseShellExecute = $false
    $probe.StartInfo.CreateNoWindow = $true
    $probe.StartInfo.RedirectStandardOutput = $true
    $probe.StartInfo.RedirectStandardError = $true

    try {
        $null = $probe.Start()
        $output = $probe.StandardOutput.ReadToEndAsync()
        $null = $probe.StandardError.ReadToEndAsync()
        if (-not $probe.WaitForExit($WaitMilliseconds)) {
            $probe.Kill()
            return $false
        }
        return $probe.ExitCode -eq 0 -and $output.GetAwaiter().GetResult().Trim() -eq 'linux'
    } finally {
        $probe.Dispose()
    }
}

function Write-StartupStatus {
    param([string]$Message)

    Write-Host $Message
    Add-Content -LiteralPath $logPath -Value "$(Get-Date -Format o) $Message"
}

$logPath = $null
try {
    if (-not $Install) {
        $logDirectory = Join-Path $repoRoot '.data'
        $null = New-Item -ItemType Directory -Path $logDirectory -Force
        $logPath = Join-Path $logDirectory 'windows-startup.log'
        Set-Content -LiteralPath $logPath -Value "$(Get-Date -Format o) Frame startup"
    }

    if (-not $MakePath) {
        $make = Get-Command make.exe -CommandType Application -ErrorAction SilentlyContinue
        if (-not $make) {
            throw 'Install GNU Make for Windows and add make.exe to PATH, or supply -MakePath.'
        }
        $MakePath = $make.Source
    }
    if (-not (Test-Path -LiteralPath $MakePath -PathType Leaf)) {
        throw "GNU Make executable not found at '$MakePath'."
    }
    $MakePath = (Resolve-Path -LiteralPath $MakePath).ProviderPath

    if (-not (Test-Path -LiteralPath (Join-Path $repoRoot '.env') -PathType Leaf)) {
        throw 'Create .env from .env.example in the repository root before starting Frame.'
    }

    $dockerDesktop = @(
        (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe')
        (Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe')
    ) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    if (-not $dockerDesktop) {
        throw 'Install Docker Desktop for Windows in its standard per-user or all-users location.'
    }
    $dockerPath = Join-Path (Split-Path -Parent $dockerDesktop) 'resources\bin\docker.exe'
    if (-not (Test-Path -LiteralPath $dockerPath -PathType Leaf)) {
        throw "Docker CLI not found at '$dockerPath'. Check your Docker Desktop installation."
    }

    if ($Install) {
        $user = [System.Security.Principal.WindowsIdentity]::GetCurrent()
        $userSid = $user.User.Value
        $arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "{0}" -MakePath "{1}" -TimeoutSeconds {2}' -f $PSCommandPath, $MakePath, $TimeoutSeconds
        $powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
        $action = New-ScheduledTaskAction -Execute $powershell `
            -Argument $arguments -WorkingDirectory $repoRoot
        # The interactive principal selects the local account by SID across PC renames.
        $trigger = New-ScheduledTaskTrigger -AtLogOn
        $principal = New-ScheduledTaskPrincipal -UserId $userSid -LogonType Interactive
        $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew `
            -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
        $null = Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger `
            -Principal $principal -Settings $settings -Force
        Write-Host "Registered '$taskName' for $($user.Name)."
        return
    }

    $sessionId = (Get-Process -Id $PID).SessionId
    $desktopProcess = Get-Process -Name 'Docker Desktop' -ErrorAction SilentlyContinue |
        Where-Object SessionId -eq $sessionId
    if (-not $desktopProcess) {
        Write-StartupStatus 'Starting Docker Desktop.'
        Start-Process -FilePath $dockerDesktop -WindowStyle Hidden
    }

    $originalPath = $env:PATH
    $originalContext = $env:DOCKER_CONTEXT
    Push-Location -LiteralPath $repoRoot
    try {
        $env:PATH = "$(Split-Path -Parent $dockerPath);$originalPath"
        $env:DOCKER_CONTEXT = 'desktop-linux'
        Write-StartupStatus "Waiting up to $TimeoutSeconds seconds for Docker Desktop's Linux engine."

        $timer = [System.Diagnostics.Stopwatch]::StartNew()
        $remaining = $TimeoutSeconds * 1000
        while ($remaining -gt 0) {
            if (Test-DockerEngine $dockerPath ([Math]::Min(5000, $remaining))) {
                Write-StartupStatus 'Docker Desktop is ready. Running make start.'
                & $MakePath start
                $makeExitCode = $LASTEXITCODE
                Write-StartupStatus "make start exited with code $makeExitCode."
                exit $makeExitCode
            }

            $remaining = $TimeoutSeconds * 1000 - [int]$timer.ElapsedMilliseconds
            if ($remaining -gt 0) {
                Start-Sleep -Milliseconds ([Math]::Min(2000, $remaining))
                $remaining = $TimeoutSeconds * 1000 - [int]$timer.ElapsedMilliseconds
            }
        }
        throw 'Docker Desktop did not become ready. Open Docker Desktop and verify that Linux containers are enabled.'
    } finally {
        Pop-Location
        $env:PATH = $originalPath
        $env:DOCKER_CONTEXT = $originalContext
    }
} catch {
    if ($logPath) {
        Add-Content -LiteralPath $logPath -Value "$(Get-Date -Format o) $($_.Exception.Message)" -ErrorAction SilentlyContinue
    }
    Write-Error $_ -ErrorAction Continue
    exit 1
}
