# Builds Guild Board's Android app. Run from anywhere:
#     powershell -ExecutionPolicy Bypass -File phone\build.ps1            the interface, then a debug APK
#     powershell -ExecutionPolicy Bypass -File phone\build.ps1 -Check     a debug APK of the test page in www-check
#     powershell -ExecutionPolicy Bypass -File phone\build.ps1 -MakeKey   makes the Android signing key, once
#     powershell -ExecutionPolicy Bypass -File phone\build.ps1 -Release   a signed release APK
# -Install puts the APK just built on the one phone connected over USB.
# It changes no environment variable and no setting of this PC: what it sets is for its own run alone.
param(
    [switch]$Check,
    [switch]$Release,
    [switch]$MakeKey,
    [switch]$Install
)

$ErrorActionPreference = 'Stop'
$phone = $PSScriptRoot
$android = Join-Path $phone 'android'
$web = Join-Path (Split-Path -Parent $phone) 'web'
$keys = Join-Path $env:USERPROFILE '.guildboard'
$keyFile = Join-Path $keys 'android-release.jks'
$passwordFile = Join-Path $keys 'android-release.pass'

function Stop-Build([string]$Message) {
    Write-Output $Message
    exit 1
}

# Gradle 8.14.3 runs on Java up to 24, and Capacitor 8 compiles for Java 21.
function Find-Jdk {
    $places = @($env:JAVA_HOME)
    foreach ($pattern in @(
            (Join-Path $env:LOCALAPPDATA 'guildboard-dev\jdk-21\*'),
            (Join-Path $env:ProgramFiles 'Microsoft\jdk-*'),
            (Join-Path $env:ProgramFiles 'Eclipse Adoptium\jdk-*'),
            (Join-Path $env:ProgramFiles 'Java\jdk-*'),
            (Join-Path $env:ProgramFiles 'Android\Android Studio\jbr'))) {
        $places += @(Get-Item -Path $pattern -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
    }
    foreach ($place in $places) {
        if (-not $place) { continue }
        $release = Join-Path $place 'release'
        if (-not (Test-Path -LiteralPath (Join-Path $place 'bin\javac.exe'))) { continue }
        if (-not (Test-Path -LiteralPath $release)) { continue }
        if ((Get-Content -LiteralPath $release -Raw) -match 'JAVA_VERSION="(\d+)') {
            if ([int]$Matches[1] -ge 21 -and [int]$Matches[1] -le 24) { return $place }
        }
    }
    Stop-Build ('No JDK 21 to 24 was found. Unpack Eclipse Temurin 21 (the zip from adoptium.net) into ' +
        (Join-Path $env:LOCALAPPDATA 'guildboard-dev\jdk-21') + ' and run this again.')
}

function Find-Sdk {
    foreach ($place in @($env:ANDROID_HOME, (Join-Path $env:LOCALAPPDATA 'Android\Sdk'))) {
        if ($place -and (Test-Path -LiteralPath (Join-Path $place 'platforms'))) { return $place }
    }
    Stop-Build 'No Android SDK was found. Install it with Android Studio, or set ANDROID_HOME to it.'
}

function Invoke-Step([string]$What, [scriptblock]$Step) {
    Write-Output "== $What"
    & $Step
    if ($LASTEXITCODE -ne 0) { throw "$What failed (exit code $LASTEXITCODE)." }
}

# npm ci when the packages are missing or older than the lock file.
function Install-Packages([string]$Folder) {
    $done = Join-Path $Folder 'node_modules\.package-lock.json'
    $lock = Join-Path $Folder 'package-lock.json'
    if ((Test-Path -LiteralPath $done) -and (Get-Item -LiteralPath $done).LastWriteTime -ge (Get-Item -LiteralPath $lock).LastWriteTime) {
        return
    }
    Invoke-Step "npm ci in $Folder" { npm.cmd ci --prefix $Folder --no-audit --no-fund }
}

if ($Check -and ($Release -or $MakeKey)) { Stop-Build '-Check builds a debug APK only.' }

$jdk = Find-Jdk
Write-Output "JDK: $jdk"

if ($MakeKey) {
    if ((Test-Path -LiteralPath $keyFile) -or (Test-Path -LiteralPath $passwordFile)) {
        Stop-Build "There is a key already: $keyFile. It is left as it is."
    }
    New-Item -ItemType Directory -Force -Path $keys | Out-Null
    $bytes = New-Object byte[] 32
    $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $random.GetBytes($bytes)
    $random.Dispose()
    $password = [Convert]::ToBase64String($bytes)
    $before = $env:GB_ANDROID_KEY_PASSWORD
    try {
        # Handed to keytool through the environment of this run, never on a command line.
        $env:GB_ANDROID_KEY_PASSWORD = $password
        Invoke-Step 'Making the key' {
            & (Join-Path $jdk 'bin\keytool.exe') -genkeypair -keystore $keyFile -storetype PKCS12 -alias guildboard `
                -keyalg RSA -keysize 4096 -validity 18250 -dname 'CN=Guild Board' `
                '-storepass:env' GB_ANDROID_KEY_PASSWORD '-keypass:env' GB_ANDROID_KEY_PASSWORD
        }
        [System.IO.File]::WriteAllText($passwordFile, $password)
    }
    finally {
        $env:GB_ANDROID_KEY_PASSWORD = $before
    }
    Write-Output "Made $keyFile and $passwordFile."
    Write-Output 'Back both up with the release key. Without them an installed app cannot be updated, only installed anew.'
    exit 0
}

if ($Release -and -not ((Test-Path -LiteralPath $keyFile) -and (Test-Path -LiteralPath $passwordFile))) {
    Stop-Build "There is no Android signing key at $keyFile. Make it once with: build.ps1 -MakeKey"
}

$sdk = Find-Sdk

$before = @{
    JAVA_HOME = $env:JAVA_HOME
    ANDROID_HOME = $env:ANDROID_HOME
    GB_PHONE_WWW = $env:GB_PHONE_WWW
    GB_ANDROID_KEYSTORE = $env:GB_ANDROID_KEYSTORE
    GB_ANDROID_KEY_PASSWORD = $env:GB_ANDROID_KEY_PASSWORD
}
$self = [System.Diagnostics.Process]::GetCurrentProcess()
$priority = $self.PriorityClass
$from = Get-Location
try {
    # Below normal, which everything this run starts takes over, so that a game on this PC keeps the processor.
    $self.PriorityClass = [System.Diagnostics.ProcessPriorityClass]::BelowNormal
    $env:JAVA_HOME = $jdk
    $env:ANDROID_HOME = $sdk
    $env:GB_PHONE_WWW = if ($Check) { 'www-check' } else { $null }
    $env:GB_ANDROID_KEYSTORE = $null
    $env:GB_ANDROID_KEY_PASSWORD = $null

    Install-Packages $phone
    if (-not $Check) {
        Install-Packages $web
        $scripts = (Get-Content -LiteralPath (Join-Path $web 'package.json') -Raw | ConvertFrom-Json).scripts
        if (-not $scripts.'build:phone') { throw 'web/package.json has no build:phone script. -Check builds the test page.' }
        Invoke-Step 'Building the interface' { npm.cmd run build:phone --prefix $web }
    }

    Set-Location -LiteralPath $phone
    Invoke-Step 'Copying the pages into the Android project' { node.exe node_modules\@capacitor\cli\bin\capacitor sync android }

    $type = 'debug'
    if ($Release) {
        $type = 'release'
        $env:GB_ANDROID_KEYSTORE = $keyFile
        $env:GB_ANDROID_KEY_PASSWORD = [System.IO.File]::ReadAllText($passwordFile).Trim()
    }
    $task = 'assemble' + $type.Substring(0, 1).ToUpper() + $type.Substring(1)
    Invoke-Step "Gradle $task" { & (Join-Path $android 'gradlew.bat') -p $android --max-workers=2 --no-daemon $task }

    $apk = Join-Path $android "app\build\outputs\apk\$type\app-$type.apk"
    if (-not (Test-Path -LiteralPath $apk)) { throw "Gradle left no APK at $apk." }
    Write-Output ("APK: $apk ({0:N1} MB)" -f ((Get-Item -LiteralPath $apk).Length / 1MB))

    if ($Install) {
        $adb = Join-Path $sdk 'platform-tools\adb.exe'
        if (-not (Test-Path -LiteralPath $adb)) { throw "No adb at $adb." }
        $devices = @(& $adb devices | Where-Object { $_ -match "^(\S+)\s+device$" } | ForEach-Object { ($_ -split '\s+')[0] })
        if ($devices.Count -ne 1) {
            throw "$($devices.Count) phones are connected. Connect one, with USB debugging allowed, and run this again."
        }
        Invoke-Step 'Installing on the phone' { & $adb -s $devices[0] install -r $apk }
    }
}
catch {
    Write-Output $_.Exception.Message
    exit 1
}
finally {
    foreach ($name in $before.Keys) { Set-Item -Path "env:$name" -Value $before[$name] }
    $self.PriorityClass = $priority
    Set-Location -LiteralPath $from
}
