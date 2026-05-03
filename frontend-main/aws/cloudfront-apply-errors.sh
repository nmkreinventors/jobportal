#!/usr/bin/env bash
# Usage: ./aws/cloudfront-apply-errors.sh <DISTRIBUTION_ID>
# Applies SPA error-page routing to the given CloudFront distribution.
# Run once when setting up the distribution (or after any distribution update).

set -euo pipefail

DISTRIBUTION_ID="${1:?Usage: $0 <DISTRIBUTION_ID>}"
CONFIG_FILE="$(dirname "$0")/cloudfront-spa-error-pages.json"

aws cloudfront update-distribution \
  --id "$DISTRIBUTION_ID" \
  --custom-error-responses "file://$CONFIG_FILE"

echo "Custom error responses applied to distribution $DISTRIBUTION_ID"
