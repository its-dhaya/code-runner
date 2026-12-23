# Code Runner installer
# Usage: irm https://raw.githubusercontent.com/its-dhaya/code-runner/main/install.ps1 | iex
& {
    $ErrorActionPreference = "Stop"
    $repo = "its-dhaya/code-runner"

    $langs = @(
        @{ Name = "Python"; Cmd = "python"; Id = "Python.Python.3.13"; Extra = @("--override", "/quiet PrependPath=1") }
        @{ Name = "Java";   Cmd = "javac";  Id = "EclipseAdoptium.Temurin.21.JDK"; Extra = @() }
        @{ Name = "C++";    Cmd = "g++";    Id = "BrechtSanders.WinLibs.POSIX.UCRT"; Extra = @() }
    )

    function Update-Path {
        $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" +
                    [Environment]::GetEnvironmentVariable("Path", "User")
    }

    function Test-Tool($cmd) {
        # running it also rejects the fake Microsoft Store "python"
        try { & $cmd --version *> $null; return $LASTEXITCODE -eq 0 } catch { return $false }
    }

    Write-Host "`nWhich languages do you want?"
    for ($i = 0; $i -lt $langs.Count; $i++) { Write-Host "  $($i + 1). $($langs[$i].Name)" }
    $answer = Read-Host "Enter numbers separated by commas (default: 1)"
    if (-not $answer) { $answer = "1" }

    Update-Path
    foreach ($n in ($answer -split "[,\s]+" | Where-Object { $_ -match "^[1-3]$" } | Select-Object -Unique)) {
        $l = $langs[[int]$n - 1]
        if (Test-Tool $l.Cmd) { Write-Host "$($l.Name) already installed." -ForegroundColor Green; continue }

        if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
            throw "winget not found. Install 'App Installer' from the Microsoft Store."
        }
        Write-Host "Installing $($l.Name)..."
        $extra = $l.Extra
        winget install --id $l.Id -e --accept-package-agreements --accept-source-agreements @extra
        Update-Path
        if (-not (Test-Tool $l.Cmd)) { Write-Warning "$($l.Name) not detected. Restart your PC and check again." }
    }

    Write-Host "`nDownloading Code Runner..."
    $release = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest"
    $asset = $release.assets | Where-Object { $_.name -like "*-setup.exe" } | Select-Object -First 1
    if (-not $asset) { throw "No installer found in the latest release." }

    $dir = Join-Path $env:TEMP ("code-runner-" + [guid]::NewGuid())
    New-Item -ItemType Directory -Path $dir | Out-Null
    $file = Join-Path $dir $asset.name
    Invoke-WebRequest $asset.browser_download_url -OutFile $file -UseBasicParsing
    Start-Process $file -ArgumentList "/S" -Wait
    Write-Host "Done! Open Code Runner from the Start menu." -ForegroundColor Green
}