#!/usr/bin/env bash
# Admin: set how many days photos (meals and school flyers) live in S3 (default 30). The rule covers
# the whole bucket: kooki keeps nothing else there.
# Usage: scripts/set-photo-retention.sh <bucket-name> [days]   (DRY_RUN=1 prints the rule only)
# Runs with Jaime's own AWS CLI credentials; never commit those.
set -euo pipefail

BUCKET="${1:?Usage: $0 <bucket-name> [days]}"
DAYS="${2:-30}"

if ! [[ "$DAYS" =~ ^[0-9]+$ ]] || (( DAYS < 1 || DAYS > 365 )); then
  echo "days must be an integer between 1 and 365" >&2
  exit 1
fi

RULES=$(cat <<JSON
{
  "Rules": [
    {
      "ID": "kooki-photos-retention",
      "Status": "Enabled",
      "Filter": {},
      "Expiration": { "Days": ${DAYS} },
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 1 }
    }
  ]
}
JSON
)

if [[ "${DRY_RUN:-0}" == "1" ]]; then
  echo "$RULES"
  exit 0
fi

aws s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" --lifecycle-configuration "$RULES"
echo "Photos in s3://${BUCKET} now expire after ${DAYS} day(s)."
echo "Remember to update app_settings.photo_retention_days so the UI shows the same value."
