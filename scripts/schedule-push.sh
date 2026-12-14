#!/usr/bin/env bash
# Admin: calls POST /api/push/daily every day at 8:17 in Mexico City with Amazon EventBridge. GitHub's own
# schedule runs hours late, which is fine for the keep-alive and the purge but not for a morning card.
# Usage: scripts/schedule-push.sh <https://app-url>   create it, or point it at another URL or token
#        scripts/schedule-push.sh remove               delete everything this script made
#        DRY_RUN=1 scripts/schedule-push.sh <url>      print what it would set; asks for no token
# It asks for the CRON_TOKEN of that app and hands it to EventBridge, which keeps it in Secrets Manager.
# The token never goes in the command line, a file or the output. Runs with Jaime's own AWS CLI
# credentials; never commit those.
set -euo pipefail

export AWS_REGION=us-east-2 AWS_PAGER=""
NAME=kooki-daily-push
# UTC: 8:17 in Mexico City, which has no daylight saving time.
SCHEDULE="cron(17 14 * * ? *)"

ARG="${1:?Usage: $0 <https://app-url> | remove}"

# Runs an AWS command and says whether the thing exists. Any other error stops the script.
exists() {
  local error
  if error=$("$@" 2>&1 >/dev/null); then return 0; fi
  if [[ "$error" == *ResourceNotFoundException* || "$error" == *NoSuchEntity* ]]; then return 1; fi
  echo "$error" >&2
  exit 1
}

if [[ "$ARG" == "remove" ]]; then
  if exists aws events describe-rule --name "$NAME"; then
    aws events remove-targets --rule "$NAME" --ids app >/dev/null
    aws events delete-rule --name "$NAME"
  fi
  if exists aws events describe-api-destination --name "$NAME"; then aws events delete-api-destination --name "$NAME"; fi
  if exists aws events describe-connection --name "$NAME"; then aws events delete-connection --name "$NAME" >/dev/null; fi
  if exists aws iam get-role --role-name "$NAME"; then
    if exists aws iam get-role-policy --role-name "$NAME" --policy-name call-app; then
      aws iam delete-role-policy --role-name "$NAME" --policy-name call-app
    fi
    aws iam delete-role --role-name "$NAME"
  fi
  echo "The daily push is no longer scheduled."
  exit 0
fi

if ! [[ "$ARG" =~ ^https://[A-Za-z0-9.-]+/?$ ]]; then
  echo "the app URL must look like https://example.com" >&2
  exit 1
fi
ENDPOINT="${ARG%/}/api/push/daily"

if [[ "${DRY_RUN:-0}" == "1" ]]; then
  echo "$NAME: POST $ENDPOINT at $SCHEDULE (UTC), region $AWS_REGION"
  exit 0
fi

read -rsp "CRON_TOKEN of ${ARG%/}: " TOKEN
echo
if [[ -z "$TOKEN" ]]; then
  echo "no token given; nothing changed" >&2
  exit 1
fi

verb() { if exists aws events "describe-$1" --name "$NAME"; then echo "update-$1"; else echo "create-$1"; fi; }

# The token goes through pipes only. jq reads it as raw text, so any character in it is safe. What AWS
# answers is held back and shown only on failure, with the token blanked out in case it repeats it.
ACTION=$(verb connection)
if ! ANSWER=$(printf '%s' "$TOKEN" |
  jq -Rs '{ApiKeyAuthParameters: {ApiKeyName: "Authorization", ApiKeyValue: ("Bearer " + .)}}' |
  aws events "$ACTION" --name "$NAME" --authorization-type API_KEY --auth-parameters file:///dev/stdin 2>&1); then
  echo "${ANSWER//"$TOKEN"/***}" >&2
  exit 1
fi
unset TOKEN ANSWER
CONNECTION=$(aws events describe-connection --name "$NAME" --query ConnectionArn --output text)

ACTION=$(verb api-destination)
DESTINATION=$(aws events "$ACTION" --name "$NAME" --connection-arn "$CONNECTION" --invocation-endpoint "$ENDPOINT" \
  --http-method POST --invocation-rate-limit-per-second 1 --query ApiDestinationArn --output text)

RULE=$(aws events put-rule --name "$NAME" --schedule-expression "$SCHEDULE" --state ENABLED \
  --description "kooki: the card of the day by push, 8:17 in Mexico City" --query RuleArn --output text)

# Only this rule can use the role, and the role can only call this one destination.
TRUST=$(jq -n --arg rule "$RULE" '{Version: "2012-10-17", Statement: [{Effect: "Allow",
  Principal: {Service: "events.amazonaws.com"}, Action: "sts:AssumeRole",
  Condition: {ArnEquals: {"aws:SourceArn": $rule}, StringEquals: {"aws:SourceAccount": ($rule | split(":")[4])}}}]}')
if exists aws iam get-role --role-name "$NAME"; then
  aws iam update-assume-role-policy --role-name "$NAME" --policy-document "$TRUST"
else
  aws iam create-role --role-name "$NAME" --description "Lets EventBridge call kooki's daily push" \
    --assume-role-policy-document "$TRUST" >/dev/null
  aws iam wait role-exists --role-name "$NAME"
  # A new role takes a few seconds to be usable by other services.
  sleep 10
fi
aws iam put-role-policy --role-name "$NAME" --policy-name call-app --policy-document "$(jq -n --arg arn "$DESTINATION" \
  '{Version: "2012-10-17", Statement: [{Effect: "Allow", Action: "events:InvokeApiDestination", Resource: $arn}]}')"
ROLE=$(aws iam get-role --role-name "$NAME" --query Role.Arn --output text)

# A retry past the hour would arrive too late for a morning card; the app sends at most once a day.
TARGETS=$(jq -n --arg arn "$DESTINATION" --arg role "$ROLE" \
  '[{Id: "app", Arn: $arn, RoleArn: $role, Input: "{}", RetryPolicy: {MaximumRetryAttempts: 3, MaximumEventAgeInSeconds: 3600}}]')
FAILED=$(aws events put-targets --rule "$NAME" --targets "$TARGETS" --query FailedEntryCount --output text)
if [[ "$FAILED" != "0" ]]; then
  echo "EventBridge did not accept the target" >&2
  exit 1
fi

echo "Scheduled: POST $ENDPOINT every day at 8:17 in Mexico City."
echo "Connection: $(aws events describe-connection --name "$NAME" --query ConnectionState --output text)"
