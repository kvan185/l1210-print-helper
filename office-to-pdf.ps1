param(
  [Parameter(Mandatory = $true)][string]$SourcePath,
  [Parameter(Mandatory = $true)][string]$OutputPath,
  [Parameter(Mandatory = $true)][string]$Kind
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Release-ComObject {
  param([object]$ComObject)
  if ($null -ne $ComObject) {
    [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($ComObject)
  }
}

function Get-LibreOfficeBinary {
  $candidates = @(
    (Get-Command soffice.com -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
    (Get-Command soffice.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
    "C:\Program Files\LibreOffice\program\soffice.com",
    "C:\Program Files\LibreOffice\program\soffice.exe",
    "C:\Program Files (x86)\LibreOffice\program\soffice.com",
    "C:\Program Files (x86)\LibreOffice\program\soffice.exe"
  ) | Where-Object { $_ -and (Test-Path $_) }

  return $candidates | Select-Object -First 1
}

function Convert-WithLibreOffice {
  $binary = Get-LibreOfficeBinary
  if (-not $binary) {
    throw "LibreOffice is not available."
  }

  $outputDir = Split-Path -Path $OutputPath -Parent
  $expectedPath = Join-Path $outputDir "$([System.IO.Path]::GetFileNameWithoutExtension($SourcePath)).pdf"
  & $binary --headless --convert-to pdf --outdir $outputDir $SourcePath | Out-Null

  if (-not (Test-Path $expectedPath)) {
    throw "LibreOffice did not create the PDF output."
  }

  if ($expectedPath -ne $OutputPath) {
    Move-Item -LiteralPath $expectedPath -Destination $OutputPath -Force
  }
}

function Convert-WithWord {
  $word = $null
  $document = $null
  try {
    $word = New-Object -ComObject Word.Application
    $word.Visible = $false
    $word.DisplayAlerts = 0
    $document = $word.Documents.Open($SourcePath, $false, $true)
    $document.ExportAsFixedFormat($OutputPath, 17)
  } finally {
    if ($document) {
      $document.Close($false)
    }
    if ($word) {
      $word.Quit()
    }
    Release-ComObject $document
    Release-ComObject $word
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
  }
}

function Convert-WithPowerPoint {
  $powerPoint = $null
  $presentation = $null
  try {
    $powerPoint = New-Object -ComObject PowerPoint.Application
    $presentation = $powerPoint.Presentations.Open($SourcePath, $true, $false, $false)
    $presentation.SaveAs($OutputPath, 32)
  } finally {
    if ($presentation) {
      $presentation.Close()
    }
    if ($powerPoint) {
      $powerPoint.Quit()
    }
    Release-ComObject $presentation
    Release-ComObject $powerPoint
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
  }
}

function Convert-WithExcel {
  $excel = $null
  $workbook = $null
  try {
    $excel = New-Object -ComObject Excel.Application
    $excel.Visible = $false
    $excel.DisplayAlerts = $false
    $workbook = $excel.Workbooks.Open($SourcePath, 0, $true)
    $workbook.ExportAsFixedFormat(0, $OutputPath)
  } finally {
    if ($workbook) {
      $workbook.Close($false)
    }
    if ($excel) {
      $excel.Quit()
    }
    Release-ComObject $workbook
    Release-ComObject $excel
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
  }
}

function Convert-WithOffice {
  switch ($Kind) {
    "word" { Convert-WithWord; return }
    "powerpoint" { Convert-WithPowerPoint; return }
    "excel" { Convert-WithExcel; return }
    default { throw "Unsupported Office kind: $Kind" }
  }
}

$officePreferredKinds = @("word", "powerpoint", "excel")

if ($officePreferredKinds -contains $Kind) {
  try {
    Convert-WithOffice
  } catch {
    Convert-WithLibreOffice
  }
} else {
  Convert-WithLibreOffice
}

if (-not (Test-Path $OutputPath)) {
  throw "Could not create PDF output."
}
