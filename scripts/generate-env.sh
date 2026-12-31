#!/usr/bin/env bash

set -euo pipefail
IFS=$'\n\t'

[ "${BASH_VERSINFO:-0}" -ge 5 ] || (echo "Error: Bash >= 5.0 is required for this script" >&2 && exit 1)

# The generated .env holds SECRET_KEY, which signs every API token, so no other account may read it
umask 077

projectRoot="$(cd "$(dirname "${BASH_SOURCE[0]}")" && cd .. && pwd)"
secretKey=$(openssl rand -hex 32)

# Define gateway data directory and create it if it doesn't exist
gatewayDataDir="$projectRoot/apps/gateway/data"
mkdir -p "$gatewayDataDir"
gatewayDbUrl="file:$gatewayDataDir/gateway.db"

# Read .env.template and replace placeholders
envFile="$projectRoot/.env.template"
envContent=$(cat "$envFile")
# Anchor to line start so this does not also match STORAGE_SECRET_KEY=
envContent=${envContent//$'\n'SECRET_KEY=/$'\n'"SECRET_KEY=$secretKey"}
# Anchored the same way, as SETUP_TOKEN= is below, so no other key with the same ending can take the value
hashPepper=$(openssl rand -hex 32)
envContent=${envContent//$'\n'HASH_PEPPER=/$'\n'"HASH_PEPPER=$hashPepper"}
setupToken=$(openssl rand -hex 32)
envContent=${envContent//$'\n'SETUP_TOKEN=/$'\n'"SETUP_TOKEN=$setupToken"}
envContent=${envContent//GATEWAY_DATABASE_URL=/"GATEWAY_DATABASE_URL=$gatewayDbUrl"}
gatewayApiKey=$(openssl rand -hex 32)
envContent=${envContent//GATEWAY_API_KEY=/"GATEWAY_API_KEY=$gatewayApiKey"}

# Storage (S3/rustfs) credentials, shared by the api and rustfs services
storageAccessKey=$(openssl rand -hex 16)
storageSecretKey=$(openssl rand -hex 32)
envContent=${envContent//STORAGE_ACCESS_KEY=/"STORAGE_ACCESS_KEY=$storageAccessKey"}
envContent=${envContent//STORAGE_SECRET_KEY=/"STORAGE_SECRET_KEY=$storageSecretKey"}

# # Write the new .env file
envFilePath="$projectRoot/.env"
echo "$envContent" > "$envFilePath"
echo "Done! Successfully generated file: $envFilePath"
