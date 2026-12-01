# CapJ – création de la base PostgreSQL locale (Windows).
# 1. Génère un mot de passe aléatoire pour le rôle « capj ».
# 2. Crée le rôle et les bases capj + capj_test (psql demande le mot de passe du super-utilisateur postgres).
# 3. Écrit le fichier .env (jamais envoyé sur GitHub : il est dans .gitignore).
# Usage, depuis le dossier du projet :  powershell -ExecutionPolicy Bypass -File scripts\setup-db.ps1
param(
  [string]$PgHost = 'localhost',
  [int]$Port = 5432,
  [string]$SuperUser = 'postgres'
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

# psql : celui du PATH, sinon la version la plus récente installée dans Program Files.
$psql = (Get-Command psql -ErrorAction SilentlyContinue).Source
if (-not $psql) {
  $psql = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' -ErrorAction SilentlyContinue |
    Sort-Object { [double]($_.Directory.Parent.Name) } -Descending | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $psql) { throw "psql introuvable : installez PostgreSQL ou ajoutez son dossier bin au PATH." }
Write-Host "psql : $psql"

if (Test-Path .env) {
  Write-Host "Un fichier .env existe déjà : on garde son mot de passe." -ForegroundColor Yellow
  $pw = ((Get-Content .env | Where-Object { $_ -like 'DATABASE_URL=*' }) -replace '^DATABASE_URL=postgres://capj:([^@]+)@.*$', '$1')
} else {
  $bytes = New-Object byte[] 24
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $pw = ([Convert]::ToBase64String($bytes)) -replace '[+/=]', ''
}

Write-Host "Saisissez le mot de passe du super-utilisateur '$SuperUser' quand psql le demande." -ForegroundColor Cyan
& $psql -U $SuperUser -h $PgHost -p $Port -v ON_ERROR_STOP=1 -v "pw=$pw" -f db\create-db.sql
if ($LASTEXITCODE -ne 0) { throw "La création de la base a échoué (code $LASTEXITCODE)." }

if (-not (Test-Path .env)) {
  @"
# Connexion PostgreSQL – fichier local, ne jamais le partager ni le mettre sur GitHub.
DATABASE_URL=postgres://capj:$pw@${PgHost}:$Port/capj
DATABASE_URL_TEST=postgres://capj:$pw@${PgHost}:$Port/capj_test
APP_URL=http://localhost:3000
PORT=3000
"@ | Set-Content -Encoding utf8 .env
  Write-Host ".env créé." -ForegroundColor Green
}
Write-Host "Terminé. Lancez ensuite : npm install, npm run db:migrate, npm test, npm start" -ForegroundColor Green
