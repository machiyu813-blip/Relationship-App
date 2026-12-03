param([Parameter(Mandatory)][string]$Stage, [switch]$CoupleApiOnly)
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$envId = 'example-cloud-env'
$cli = Join-Path ${env:ProgramFiles(x86)} 'Tencent\微信web开发者工具\cli.bat'
$backup = Join-Path $project 'output/v2-cloud-backup'
$audit = New-Item -ItemType Directory -Path (Join-Path $project ('output/legacy-guard-verification-' + [guid]::NewGuid().ToString('N')))
function Invoke-CloudCli([string[]]$Arguments) {
    $response = & rtk proxy $cli cloud functions @Arguments --project $project --env $envId 2>&1
    $log = $response | Out-String
    if ($LASTEXITCODE -ne 0 -or $log -match '(?im)\[error\]|×|^error:') { throw $log }
    return $log
}
function Confirm-Package([string]$Expected,[string]$Actual) {
    foreach ($file in (Get-ChildItem -LiteralPath $Expected -File).Name) {
        if ((Get-FileHash (Join-Path $Expected $file)).Hash -ne (Get-FileHash (Join-Path $Actual $file)).Hash) {
            throw "Readback differs: $Actual/$file"
        }
    }
}
$names = if ($CoupleApiOnly) { @('coupleApi') } else { @('getList','getElementById','getElementByOpenId','editStar','deleteElement','addElement','editAvailable','editCredit') }
foreach ($name in $names) {
    $source = Join-Path $backup $name
    $package = Join-Path $Stage $name
    $before = New-Item -ItemType Directory -Path (Join-Path $audit.FullName ("before-" + $name))
    Invoke-CloudCli @('download','--name',$name,'--path',$before.FullName) | Out-Null
    if ((Get-FileHash (Join-Path $before.FullName 'index.js')).Hash -eq (Get-FileHash (Join-Path $package 'index.js')).Hash) {
        Confirm-Package $package $before.FullName
        Write-Output "Verified existing $name"
        continue
    }
    Confirm-Package $source $before.FullName
    Invoke-CloudCli @('deploy','--paths',$package,'--remote-npm-install=false') | Out-Null
    $after = New-Item -ItemType Directory -Path (Join-Path $audit.FullName ("after-" + $name))
    Invoke-CloudCli @('download','--name',$name,'--path',$after.FullName) | Out-Null
    Confirm-Package $package $after.FullName
    Write-Output "Verified deployed $name"
}
Write-Output "Readback directory: $($audit.FullName)"
