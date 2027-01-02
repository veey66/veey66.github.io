#!/bin/bash
# Deploy Edge Function Supabase tanpa dashboard: ./deploy_fn.sh <slug>
# butuh SB_TOKEN di /workspace/dm/.env
set -e
SLUG="$1"
DIR="/workspace/dm/supabase/functions/$SLUG"
TOKEN=$(grep SB_TOKEN /workspace/dm/.env | cut -d= -f2)
curl -s -X POST "https://api.supabase.com/v1/projects/kpijxagnouapywulhknr/functions/deploy?slug=$SLUG" \
  -H "Authorization: Bearer $TOKEN" \
  -F "metadata={\"entrypoint_path\":\"index.ts\",\"name\":\"$SLUG\",\"verify_jwt\":false};type=application/json" \
  -F "file=@$DIR/index.ts;filename=index.ts"
echo ""
