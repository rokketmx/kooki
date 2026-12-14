#!/usr/bin/env bash
# Admin: kooki's usage and cost in totals, for the contest article. It reads counts, never what anyone
# wrote, and prints no emails or ids.
# Usage: scripts/usage-report.sh [preview|production] [since YYYY-MM-DD]   (COSTS=1 adds Cost Explorer)
# Each Cost Explorer request costs USD 0.01. Needs jq, Docker (aws amplifygen3 db query) and Jaime's own
# AWS CLI credentials.
#
# The database keeps 30 days of counts, so every run saves what it read in docs/drafts/usage/ (ignored by
# git) and the turns per day add up across the saved files. Run it at least once a month.
set -euo pipefail
cd "$(dirname "$0")/.."

ENVIRONMENT="${1:-preview}"
SINCE="${2:-2026-12-09}"
DIR="docs/drafts/usage"
TODAY=$(date +%F)

if ! [[ "$ENVIRONMENT" =~ ^(preview|production)$ ]]; then
  echo "environment must be preview or production" >&2
  exit 1
fi
if ! [[ "$SINCE" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
  echo "since must look like 2026-12-23" >&2
  exit 1
fi

# "admins" is Jaime's own use; "everyone" is every account. Days are Mexico City days; the turn counters
# use UTC days, like the daily caps. Fog mode records no events, so those captures only show as turns.
SQL=$(cat <<SQL
with ev as (
  select e.type, (e.at at time zone 'America/Mexico_City')::date as day,
         exists (select 1 from public.app_admins a where a.user_id = e.user_id) as is_admin
    from public.interaction_events e
), recent as (
  select * from ev where day >= date '${SINCE}'
), totals as (
  select who,
         count(distinct day) as active_days,
         count(*) filter (where type = 'capture') as captures,
         count(*) filter (where type = 'hint_shown') as questions_shown,
         count(*) filter (where type = 'hint_accepted') as questions_accepted,
         count(*) filter (where type = 'hint_dismissed') as questions_dismissed,
         count(*) filter (where type = 'breakdown_requested') as made_smaller,
         count(*) filter (where type = 'meal_logged') as meals
    from (select 'everyone' as who, * from recent union all select 'admins', * from recent where is_admin) t
   group by who
)
select json_build_object(
  'totals', coalesce((select json_object_agg(who, to_jsonb(totals) - 'who') from totals), '{}'),
  'turns', coalesce((select json_agg(json_build_object('day', day, 'scope', scope, 'count', count) order by day, scope)
                       from public.daily_usage where scope in ('turn', 'demo')), '[]')
)::text as report
SQL
)

mkdir -p "$DIR"
aws amplifygen3 db query "$SQL" --app kooki --env "$ENVIRONMENT" --output json \
  | jq -e --arg env "$ENVIRONMENT" --arg since "$SINCE" --arg day "$TODAY" \
      '{env: $env, since: $since, taken_on: $day} + (.[0].report | fromjson)' > "$DIR/$ENVIRONMENT-$TODAY.json.new"
mv "$DIR/$ENVIRONMENT-$TODAY.json.new" "$DIR/$ENVIRONMENT-$TODAY.json"

echo "== Use since ${SINCE} (${ENVIRONMENT}) =="
jq -r '.totals | if . == {} then "No events yet." else to_entries[] | "\(.key): " + (.value | to_entries | map("\(.key) \(.value)") | join(" · ")) end' \
  "$DIR/$ENVIRONMENT-$TODAY.json"

# A day can be in several files: the highest count is the last one read.
turns() {
  jq -s --arg since "$SINCE" '[.[].turns[] | select(.day >= $since)] | group_by([.day, .scope])
    | map(max_by(.count))' "$@"
}
echo
echo "== Model turns per day since ${SINCE}, from every saved file (${ENVIRONMENT}) =="
turns "$DIR/$ENVIRONMENT"-*.json | jq -r 'group_by(.day)[] | "\(.[0].day)  " + (map("\(.scope) \(.count)") | join(" · "))'

[[ "${COSTS:-0}" == "1" ]] || exit 0

# Usage before credits, so the article shows what it costs and not what the account was forgiven. The
# account may run other things: only Amplify, Bedrock, S3 and CloudWatch are listed. The bill arrives
# about a day late, so costs and the turns they pay for both stop two days ago.
CUTOFF=$(date -d "$TODAY - 1 day" +%F)
if ! [[ "$SINCE" < "$CUTOFF" ]]; then
  echo
  echo "Costs: the bill runs about a day late; there is nothing to compare since ${SINCE} yet."
  exit 0
fi
COSTS_FILE="$DIR/costs-$TODAY.json"
aws ce get-cost-and-usage --region us-east-1 --granularity MONTHLY --metrics UnblendedCost \
  --time-period "Start=${SINCE},End=${CUTOFF}" \
  --filter '{"Dimensions":{"Key":"RECORD_TYPE","Values":["Usage"]}}' \
  --group-by Type=DIMENSION,Key=SERVICE --output json \
  | jq '[.ResultsByTime[].Groups[] | {service: .Keys[0], usd: (.Metrics.UnblendedCost.Amount | tonumber)}
         | select(.service | test("Amplify|Bedrock|Nova|Simple Storage|CloudWatch"))]
        | group_by(.service) | map({service: .[0].service, usd: (map(.usd) | add)})' > "$COSTS_FILE"

echo
echo "== Cost from ${SINCE} until ${CUTOFF} (not included), before credits, the whole AWS account =="
jq -r 'if length == 0 then "Nothing billed yet for these services." else .[] | "\(.service): USD \(.usd * 1000000 | round / 1000000)" end' "$COSTS_FILE"

# Both environments share the Bedrock bill, so the turns of both count.
TURNS=$(for e in preview production; do
  if compgen -G "$DIR/$e-*.json" > /dev/null; then turns "$DIR/$e"-*.json; fi
done | jq -s --arg cutoff "$CUTOFF" '[.[][] | select(.day < $cutoff) | .count] | add // 0')
jq -r --argjson turns "$TURNS" '([.[] | select(.service | test("Bedrock|Nova")) | .usd] | add // 0) as $usd
  | "Model turns in those days: \($turns)" + (if $turns > 0 then " · Bedrock per turn: USD \($usd / $turns * 1000000 | round / 1000000)" else "" end)' "$COSTS_FILE"
