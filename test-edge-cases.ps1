# Comprehensive Edge Case Test Script
# Runs all tests in a single session to avoid rate limiting issues

$IP = "10.99.88.77"  # Fresh IP for each run
$BASE = "http://localhost:3000"

function Invoke-Test {
    param([string]$Method, [string]$Uri, [string]$Body, [Microsoft.PowerShell.Commands.WebRequestSession]$Session)
    $headers = @{"X-Forwarded-For"=$IP}
    $params = @{ Uri=$Uri; Method=$Method; WebSession=$Session; UseBasicParsing=$true; Headers=$headers }
    if ($Body) { $params["ContentType"]="application/json"; $params["Body"]=$Body }
    try {
        $resp = Invoke-WebRequest @params -ErrorAction Stop
        return @{ ok=$true; status=$resp.StatusCode; body=$resp.Content }
    } catch {
        $r = $_.Exception.Response
        if ($r) {
            $code = [int]$r.StatusCode
            try {
                $stream = $r.Content.ReadAsStreamAsync().GetAwaiter().GetResult()
                $sr = New-Object System.IO.StreamReader($stream)
                $bt = $sr.ReadToEnd()
                $sr.Close()
            } catch { $bt = "N/A" }
            return @{ ok=$false; status=$code; body=$bt }
        }
        return @{ ok=$false; status=0; body=$_.Exception.Message }
    }
}

function Wait-Then($seconds) { Start-Sleep -Seconds $seconds }
function Write-Test($id, $name, $expected, $actual) {
    $status = $actual.status
    $body = $actual.body
    $pass = $false
    foreach ($e in $expected) {
        if ($status -eq $e) { $pass = $true; break }
    }
    $result = if ($pass) { "PASS" } else { "FAIL" }
    Write-Output "$id : $name"
    Write-Output "  Expected: $($expected -join ' or ')"
    Write-Output "  Actual:   $status | $($body.Substring(0, [Math]::Min(250, $body.Length)))"
    Write-Output "  Result:   $result"
    Write-Output ""
}

# ============================================================
# SIGN IN
# ============================================================
Write-Output "=========================================="
Write-Output "SIGNING IN..."
Write-Output "=========================================="

$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$signin = Invoke-Test -Method "POST" -Uri "$BASE/api/auth/sign-in/email" -Body '{"email":"owner@example.com","password":"Passw0rd!2026"}' -Session $session
Write-Output "Sign-in: $($signin.status)"
if (-not $signin.ok) {
    Write-Output "FATAL: Cannot sign in. Body: $($signin.body)"
    exit 1
}
$userId = ($signin.body | ConvertFrom-Json).user.id
Write-Output "User ID: $userId"

Wait-Then 3

# ============================================================
# GROUP A: MONEY HANDLING EDGE CASES
# ============================================================
Write-Output "`n=========================================="
Write-Output "GROUP A: MONEY HANDLING EDGE CASES"
Write-Output "=========================================="

# A1: Zero-cost line item
$a1 = Invoke-Test -Method "POST" -Uri "$BASE/api/quotations" -Body (@{
    title="A1-ZeroCost"; lineItems=@(@{description="Free work";quantity=1;unitCostPence=0;vatRateBp=2000})
} | ConvertTo-Json -Depth 5) -Session $session
Write-Test "A1" "Zero-cost line item" @(201) $a1
$a1Id = if ($a1.ok) { ($a1.body | ConvertFrom-Json).data.quote.id } else { $null }

Wait-Then 2

# A2: Negative cost
$a2 = Invoke-Test -Method "POST" -Uri "$BASE/api/quotations" -Body (@{
    title="A2-NegCost"; lineItems=@(@{description="Bad";quantity=1;unitCostPence=-100;vatRateBp=2000})
} | ConvertTo-Json -Depth 5) -Session $session
Write-Test "A2" "Negative cost (-100 pence)" @(400) $a2

Wait-Then 2

# A3: Very large cost
$a3 = Invoke-Test -Method "POST" -Uri "$BASE/api/quotations" -Body (@{
    title="A3-HugeCost"; lineItems=@(@{description="Huge";quantity=1;unitCostPence=99999999999;vatRateBp=2000})
} | ConvertTo-Json -Depth 5) -Session $session
Write-Test "A3" "Very large cost (99999999999)" @(201,400) $a3

Wait-Then 2

# A4: Fractional pence
$a4 = Invoke-Test -Method "POST" -Uri "$BASE/api/quotations" -Body (@{
    title="A4-FracPence"; lineItems=@(@{description="Frac";quantity=1;unitCostPence=100.50;vatRateBp=2000})
} | ConvertTo-Json -Depth 5) -Session $session
Write-Test "A4" "Fractional pence (100.50)" @(400,201) $a4

Wait-Then 2

# A5: Negative quantity
$a5 = Invoke-Test -Method "POST" -Uri "$BASE/api/quotations" -Body (@{
    title="A5-NegQty"; lineItems=@(@{description="Neg";quantity=-1;unitCostPence=1000;vatRateBp=2000})
} | ConvertTo-Json -Depth 5) -Session $session
Write-Test "A5" "Negative quantity (-1)" @(400) $a5

Wait-Then 2

# A6: Zero quantity
$a6 = Invoke-Test -Method "POST" -Uri "$BASE/api/quotations" -Body (@{
    title="A6-ZeroQty"; lineItems=@(@{description="Zero";quantity=0;unitCostPence=1000;vatRateBp=2000})
} | ConvertTo-Json -Depth 5) -Session $session
Write-Test "A6" "Zero quantity" @(400,201) $a6

Wait-Then 2

# ============================================================
# GROUP B: QUOTATION LIFECYCLE
# ============================================================
Write-Output "`n=========================================="
Write-Output "GROUP B: QUOTATION LIFECYCLE"
Write-Output "=========================================="

# Get a fresh draft quotation for lifecycle tests
$bNewQ = Invoke-Test -Method "POST" -Uri "$BASE/api/quotations" -Body (@{
    title="B-Lifecycle-Test"; lineItems=@(@{description="Test item";quantity=1;unitCostPence=5000;vatRateBp=2000})
} | ConvertTo-Json -Depth 5) -Session $session
$bQId = if ($bNewQ.ok) { ($bNewQ.body | ConvertFrom-Json).data.quote.id } else { $null }
Write-Output "Created lifecycle test quote: $bQId"

Wait-Then 2

# B1: Status transition DRAFT -> ACCEPTED (should require SENT first?)
$b1 = Invoke-Test -Method "PATCH" -Uri "$BASE/api/quotations/$bQId/status" -Body (@{
    status="ACCEPTED"
} | ConvertTo-Json) -Session $session
Write-Test "B1" "Status DRAFT->ACCEPTED (skip SENT)" @(200,400) $b1

Wait-Then 2

# B2: Delete a non-DRAFT quotation
# First find a SENT quotation or use ACCEPTED
$bQuots = Invoke-Test -Method "GET" -Uri "$BASE/api/quotations" -Session $session
$bQtList = ($bQuots.body | ConvertFrom-Json).data.items
$bSentQt = $bQtList | Where-Object { $_.status -ne "DRAFT" } | Select-Object -First 1
if ($bSentQt) {
    $b2 = Invoke-Test -Method "DELETE" -Uri "$BASE/api/quotations/$($bSentQt.id)" -Session $session
    Write-Test "B2" "Delete non-DRAFT quotation ($($bSentQt.status))" @(400,403) $b2
} else {
    Write-Output "B2 : Delete non-DRAFT quotation"
    Write-Output "  SKIP: No non-DRAFT quotation found"
    Write-Output ""
}

Wait-Then 2

# B3: Duplicate a quotation
if ($bQId) {
    $b3 = Invoke-Test -Method "POST" -Uri "$BASE/api/quotations/$bQId/duplicate" -Session $session
    Write-Test "B3" "Duplicate quotation" @(200,201) $b3
} else {
    Write-Output "B3 : Duplicate quotation"
    Write-Output "  SKIP: No quotation to duplicate"
    Write-Output ""
}

Wait-Then 2

# ============================================================
# GROUP C: INVOICE LIFECYCLE
# ============================================================
Write-Output "`n=========================================="
Write-Output "GROUP C: INVOICE LIFECYCLE"
Write-Output "=========================================="

# Use a draft invoice
$cInvId = "cmtrgx4zg000drm34rdm48dy5"  # DRAFT, total=12000, outstanding=12000

# C1: Record a payment
$c1 = Invoke-Test -Method "POST" -Uri "$BASE/api/invoices/$cInvId/payments" -Body (@{
    amountPence=5000; method="BANK_TRANSFER"; reference="TEST-001"
} | ConvertTo-Json) -Session $session
Write-Test "C1" "Record payment (5000p on 12000p invoice)" @(200,201) $c1

Wait-Then 2

# C2: Record payment exceeding invoice total
$c2 = Invoke-Test -Method "POST" -Uri "$BASE/api/invoices/$cInvId/payments" -Body (@{
    amountPence=99999999; method="BANK_TRANSFER"; reference="TEST-OVER"
} | ConvertTo-Json) -Session $session
Write-Test "C2" "Payment exceeding invoice total" @(400) $c2

Wait-Then 2

# C3: CIS deduction check
$c3 = Invoke-Test -Method "GET" -Uri "$BASE/api/invoices/$cInvId/cis-deduction" -Session $session
Write-Test "C3" "CIS deduction on draft invoice" @(200,400,404) $c3

Wait-Then 2

# ============================================================
# GROUP D: SHARE LINKS
# ============================================================
Write-Output "`n=========================================="
Write-Output "GROUP D: SHARE LINKS"
Write-Output "=========================================="

# D1: Create share link for a quotation
$dQId = "cmtrgx58w000mrm34mpodd859"  # First DRAFT quote
$d1 = Invoke-Test -Method "POST" -Uri "$BASE/api/quotations/$dQId/share" -Body "{}" -Session $session
Write-Test "D1" "Create share link" @(200,201) $d1
$shareToken = if ($d1.ok) { ($d1.body | ConvertFrom-Json).data.token } else { $null }
Write-Output "  Share token: $shareToken"

Wait-Then 2

# D2: Access share link without auth (different IP, no session)
$noSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
if ($shareToken) {
    $d2 = Invoke-Test -Method "GET" -Uri "$BASE/s/$shareToken" -Session $noSession
    Write-Test "D2" "Access share link without auth" @(200) $d2
} else {
    Write-Output "D2 : Access share link without auth"
    Write-Output "  SKIP: No share token"
    Write-Output ""
}

Wait-Then 2

# ============================================================
# GROUP E: GDPR / PRIVACY
# ============================================================
Write-Output "`n=========================================="
Write-Output "GROUP E: GDPR / PRIVACY"
Write-Output "=========================================="

# E1: Data export
$e1 = Invoke-Test -Method "GET" -Uri "$BASE/api/privacy/export" -Session $session
Write-Test "E1" "Data export" @(200) $e1

Wait-Then 2

# E2: Right to erasure with confirmation
$e2 = Invoke-Test -Method "POST" -Uri "$BASE/api/privacy/erasure" -Body (@{
    confirm=$true
} | ConvertTo-Json) -Session $session
Write-Test "E2" "Right to erasure (confirm=true)" @(200,400,403,501) $e2

Wait-Then 2

# E2b: Right to erasure without confirmation
$e2b = Invoke-Test -Method "POST" -Uri "$BASE/api/privacy/erasure" -Body (@{
    confirm=$false
} | ConvertTo-Json) -Session $session
Write-Test "E2b" "Right to erasure (confirm=false)" @(400) $e2b

Wait-Then 2

# ============================================================
# GROUP F: CONCURRENT MODIFICATIONS
# ============================================================
Write-Output "`n=========================================="
Write-Output "GROUP F: CONCURRENT MODIFICATIONS"
Write-Output "=========================================="

$fClientId = "cmtre3mzm000brmsogfui4z5o"  # James O'Brien

# Get current client state
$fGet = Invoke-Test -Method "GET" -Uri "$BASE/api/clients/$fClientId" -Session $session
Write-Output "Current client: $(($fGet.body | ConvertTo-Json -Compress).Substring(0, [Math]::Min(200, $fGet.body.Length)))"

Wait-Then 1

# F1: Two rapid PATCH requests with different names
$f1a = Invoke-Test -Method "PATCH" -Uri "$BASE/api/clients/$fClientId" -Body (@{
    name="James O'Brien-RACE-A"
} | ConvertTo-Json) -Session $session
$f1b = Invoke-Test -Method "PATCH" -Uri "$BASE/api/clients/$fClientId" -Body (@{
    name="James O'Brien-RACE-B"
} | ConvertTo-Json) -Session $session
$fGetAfter = Invoke-Test -Method "GET" -Uri "$BASE/api/clients/$fClientId" -Session $session
$fFinalName = if ($fGetAfter.ok) { ($fGetAfter.body | ConvertFrom-Json).data.name } else { "N/A" }

Write-Output "F1 : Concurrent PATCH on same client"
Write-Output "  PATCH A (RACE-A): $($f1a.status)"
Write-Output "  PATCH B (RACE-B): $($f1b.status)"
Write-Output "  Final name: $fFinalName"
if ($fFinalName -match "RACE-[AB]") {
    Write-Output "  Result: PASS (last write wins, no corruption)"
} else {
    Write-Output "  Result: WARN (name is: $fFinalName)"
}
Write-Output ""

Wait-Then 1

# Restore original name
$restore = Invoke-Test -Method "PATCH" -Uri "$BASE/api/clients/$fClientId" -Body (@{
    name="James O'Brien"
} | ConvertTo-Json) -Session $session

Wait-Then 2

# ============================================================
# GROUP G: INPUT BOUNDARY CONDITIONS
# ============================================================
Write-Output "`n=========================================="
Write-Output "GROUP G: INPUT BOUNDARY CONDITIONS"
Write-Output "=========================================="

# G1: Very long string (10000 chars)
$longName = "A" * 10000
$g1body = @{ name=$longName; email="long@test.com" } | ConvertTo-Json
$g1 = Invoke-Test -Method "POST" -Uri "$BASE/api/clients" -Body $g1body -Session $session
Write-Test "G1" "Client name 10000 chars" @(201,400) $g1

Wait-Then 2

# G2: Unicode/emoji in fields
$g2body = @{ name="[TEST] O'Brien's cafe (Munich)"; email="unicode@test.com" } | ConvertTo-Json
$g2 = Invoke-Test -Method "POST" -Uri "$BASE/api/clients" -Body $g2body -Session $session
Write-Test "G2" "Unicode/emoji in client name" @(201) $g2

Wait-Then 2

# G3: HTML entities
$g3body = @{ name='Test <script> & "quotes" and ''apostrophes'''; email="html@test.com" } | ConvertTo-Json
$g3 = Invoke-Test -Method "POST" -Uri "$BASE/api/clients" -Body $g3body -Session $session
Write-Test "G3" "HTML entities in name" @(201) $g3

# Verify G3 stored safely
if ($g3.ok) {
    $g3id = ($g3.body | ConvertFrom-Json).data.id
    Wait-Then 2
    $g3check = Invoke-Test -Method "GET" -Uri "$BASE/api/clients/$g3id" -Session $session
    if ($g3check.ok) {
        $g3name = ($g3check.body | ConvertFrom-Json).data.name
        Write-Output "  Stored name: $g3name"
        if ($g3name -match "<script>") {
            Write-Output "  WARN: <script> tag stored as-is (escape at render time)"
        }
    }
}

Write-Output "`n=========================================="
Write-Output "ALL TESTS COMPLETE"
Write-Output "=========================================="
