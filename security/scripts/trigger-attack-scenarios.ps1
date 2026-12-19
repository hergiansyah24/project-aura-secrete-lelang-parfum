<#
.SYNOPSIS
  Reproducible Security Attack & Baseline Traffic Trigger for Tugas 3 (sec-0.3)
  Target: Local Next.js server bound to 127.0.0.1:3000 (does NOT modify/delete riggisa_db data).
  Output: security/bukti_tugas3/security-alerts.jsonl
#>
param(
    [string]$BaseUrl = "http://127.0.0.1:3000",
    [string]$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
)

$ErrorActionPreference = "Continue"
$logFile = Join-Path $RepoRoot "security\bukti_tugas3\security-alerts.jsonl"
$startedServer = $false
$serverProc = $null

function Get-Timestamps {
    $now = [DateTimeOffset]::Now
    return @{
        utc = $now.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
        wib = $now.ToOffset([TimeSpan]::FromHours(7)).ToString("yyyy-MM-ddTHH:mm:ss.fffzzz")
    }
}

function Invoke-Probe {
    param(
        [string]$ScenarioId,
        [string]$EventType,
        [string]$Severity,
        [string]$RuleId,
        [string]$Method,
        [string]$Path,
        [string]$BodyJson = "",
        [string]$Summary = ""
    )
    $uri = "$BaseUrl$Path"
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $status = 0
    try {
        if ($BodyJson -ne "") {
            $resp = Invoke-WebRequest -Uri $uri -Method $Method -ContentType "application/json" -Body $BodyJson -UseBasicParsing -TimeoutSec 10
        } else {
            $resp = Invoke-WebRequest -Uri $uri -Method $Method -UseBasicParsing -TimeoutSec 10
        }
        $status = [int]$resp.StatusCode
    } catch {
        if ($_.Exception.Response) {
            $status = [int]$_.Exception.Response.StatusCode
        } else {
            $status = 0
        }
    }
    $sw.Stop()
    $ts = Get-Timestamps
    $entry = [ordered]@{
        timestamp_utc = $ts.utc
        timestamp_wib = $ts.wib
        ntp_offset_ref = "-0.33s (time.windows.com)"
        scenario_id = $ScenarioId
        event_type = $EventType
        severity = $Severity
        rule_id = $RuleId
        method = $Method
        path = $Path
        status_code = $status
        source_ip = "127.0.0.1"
        latency_ms = $sw.ElapsedMilliseconds
        summary = $Summary
    }
    ($entry | ConvertTo-Json -Compress) | Add-Content -Path $logFile -Encoding utf8
    Write-Output "[$ScenarioId] $Method $Path -> HTTP $status ($($sw.ElapsedMilliseconds) ms)"
}

# Start Next.js bound to 127.0.0.1:3000 if not already listening
$listening = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
if (-not $listening) {
    Write-Output "Starting Next.js server on 127.0.0.1:3000..."
    $nextBin = Join-Path $RepoRoot "node_modules\.bin\next.cmd"
    $mode = if (Test-Path (Join-Path $RepoRoot ".next\BUILD_ID")) { "start" } else { "dev" }
    $serverProc = Start-Process -FilePath "cmd.exe" -WorkingDirectory $RepoRoot -ArgumentList @("/c", "`"$nextBin`" $mode -H 127.0.0.1 -p 3000") -PassThru -WindowStyle Hidden
    $startedServer = $true
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 1
        try {
            $ping = Invoke-WebRequest -Uri "$BaseUrl/api/auctions" -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
            if ($ping.StatusCode -eq 200) { break }
        } catch {}
    }
}

try {
    if (Test-Path $logFile) { Remove-Item $logFile -Force }

    # Baseline Normal (N1): Legitimate public traffic + single user typo
    Invoke-Probe -ScenarioId "N1-BASELINE" -EventType "PUBLIC_CATALOG_READ" -Severity "INFO" -RuleId "NONE" -Method "GET" -Path "/api/auctions" -Summary "Normal user browsing public auction catalog"
    Invoke-Probe -ScenarioId "N1-BASELINE" -EventType "AUTH_LOGIN_SINGLE_FAIL" -Severity "LOW" -RuleId "RULE_AUTH_SINGLE_FAIL" -Method "POST" -Path "/api/auth/login" -BodyJson '{"email":"user.normal@example.com","password":"WrongPassword1!"}' -Summary "Single login typo (benign False Positive candidate if threshold=1)"

    # Scenario 1 (S1): Brute-Force Login (6 consecutive failed attempts)
    for ($attempt = 1; $attempt -le 6; $attempt++) {
        Invoke-Probe -ScenarioId "S1-BRUTEFORCE" -EventType "AUTH_LOGIN_FAILED" -Severity $(if ($attempt -ge 5) { "HIGH" } else { "MEDIUM" }) -RuleId "RULE_AUTH_BRUTEFORCE_5X" -Method "POST" -Path "/api/auth/login" -BodyJson "{`"email`":`"admin@riggisa.local`",`"password`":`"BruteAttempt$attempt!`",`"attempt`":$attempt}" -Summary "Brute-force login attempt #$attempt against privileged account"
    }

    # Scenario 2 (S2): Unauthorized Admin / Privilege Escalation Probe
    Invoke-Probe -ScenarioId "S2-UNAUTH-ADMIN" -EventType "ADMIN_ENDPOINT_PROBE" -Severity "HIGH" -RuleId "RULE_UNAUTH_ADMIN_ACCESS" -Method "GET" -Path "/api/admin/users" -Summary "Unauthenticated access attempt to admin users list"
    Invoke-Probe -ScenarioId "S2-UNAUTH-ADMIN" -EventType "ADMIN_AUDIT_PROBE" -Severity "HIGH" -RuleId "RULE_UNAUTH_ADMIN_ACCESS" -Method "GET" -Path "/api/admin/audit-logs" -Summary "Unauthenticated access attempt to admin audit logs"
    Invoke-Probe -ScenarioId "S2-UNAUTH-ADMIN" -EventType "ADMIN_ACTION_PROBE" -Severity "HIGH" -RuleId "RULE_UNAUTH_ADMIN_MUTATION" -Method "DELETE" -Path "/api/auctions/00000000-0000-0000-0000-000000000000" -Summary "Unauthenticated DELETE attempt on auction resource"

    # Scenario 3 (S3): Tampered Payload & Injection Probe on Bid Endpoints
    Invoke-Probe -ScenarioId "S3-TAMPER-PAYLOAD" -EventType "BID_COMMIT_INJECTION_PROBE" -Severity "HIGH" -RuleId "RULE_MALFORMED_OR_INJECTION_PAYLOAD" -Method "POST" -Path "/api/bids/commit" -BodyJson '{"auctionId":"'' OR 1=1 --","commitment":"tampered_non_hex","amount":-99999}' -Summary "SQLi-like string and negative amount tampered payload on /api/bids/commit"
    Invoke-Probe -ScenarioId "S3-TAMPER-PAYLOAD" -EventType "BID_REVEAL_TAMPER_PROBE" -Severity "HIGH" -RuleId "RULE_TAMPERED_REVEAL_OR_UNAUTH" -Method "POST" -Path "/api/bids/reveal" -BodyJson '{"auctionId":"<script>alert(1)</script>","amount":0,"nonce":"deadbeef"}' -Summary "XSS-like auctionId and zero amount tampered payload on /api/bids/reveal"

    Write-Output "LOG_SAVED=$logFile"
} finally {
    if ($startedServer -and $serverProc) {
        # Stop cmd.exe and child node processes started by this script
        Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq $serverProc.Id } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
        Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue
    }
}
