$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$urls = [Console]::In.ReadToEnd() | ConvertFrom-Json
$output = @($urls | ForEach-Object -Parallel {
  $url = $_
  if (([Uri]$url).Host -notin @('query1.finance.yahoo.com','push2his.eastmoney.com')) { return }
  try {
    $data = Invoke-RestMethod -Uri $url -TimeoutSec 8 -MaximumRedirection 0 -UserAgent 'Mozilla/5.0' -ErrorAction Stop
    @{url=$url; data=$data}
  } catch {
    @{url=$url; data=$null}
  }
} -ThrottleLimit 5)
ConvertTo-Json -Depth 35 -Compress -InputObject $output
