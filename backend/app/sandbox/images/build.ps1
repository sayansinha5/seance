# Build the Séance sandbox images: seance-py2, seance-py3, seance-node.
# Internet is needed only at build time; runtime uses --network none.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
foreach ($name in 'py2', 'py3', 'node') {
    Write-Host "Building seance-$name"
    docker build -f "$name.Dockerfile" -t "seance-${name}:latest" .
    if ($LASTEXITCODE -ne 0) { throw "Build failed for seance-$name" }
}
