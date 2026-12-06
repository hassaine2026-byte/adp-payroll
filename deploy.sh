#!/usr/bin/env bash
# Deploy the ADP Payroll app to Vercel once the project exists.
#
# The connected Vercel account cannot create projects right now, so this
# script does NOT create the project. First create the empty project
# (adp-payroll) in the Vercel dashboard under Hass Team and connect the
# Blob store so BLOB_READ_WRITE_TOKEN is set. Then run:
#
#   ./deploy.sh adp-payroll
#
# What it does:
#   1. Uploads every source file with `vercel call-tool --name upload_file`
#      (base64 content, SHA1 digest, size). Skips node_modules, .next,
#      .git and data/ (local sample tables are never uploaded).
#   2. Creates a production deployment with
#      `vercel call-tool --name create_deployment`, passing the uploaded
#      files as {file, sha, size} references.
#
# Usage: ./deploy.sh [project-name]   (default: adp-payroll)
set -euo pipefail

PROJECT="${1:-adp-payroll}"
TEAM_ID="team_O5zTuRW8Nh16kZius23M6qhR"
VERCEL_BIN="/opt/hatch/bin/vercel"
APP_DIR="$(cd "$(dirname "$0")" && pwd)"

cd "$APP_DIR"

# Collect the source files to upload (relative paths, one per line).
mapfile -t FILES < <(
  find . -type f \
    -not -path './node_modules/*' \
    -not -path './.next/*' \
    -not -path './.git/*' \
    -not -path './data/*' \
    -not -name 'deploy.sh' \
  | sed 's|^\./||' | sort
)

if [ "${#FILES[@]}" -eq 0 ]; then
  echo "No files found to upload." >&2
  exit 1
fi

echo "Uploading ${#FILES[@]} files to Vercel (project: $PROJECT, team: $TEAM_ID)..."

# Upload each file, and record {file, sha, size} for the deployment call.
MANIFEST="$(mktemp)"
trap 'rm -f "$MANIFEST"' EXIT
: > "$MANIFEST"

for rel in "${FILES[@]}"; do
  sha="$(sha1sum "$rel" | awk '{print $1}')"
  size="$(stat -c%s "$rel")"
  b64="$(base64 -w0 "$rel")"
  args="$(python3 -c '
import json, sys
print(json.dumps({
  "requestBody": sys.argv[1],
  "teamId": sys.argv[2],
  "xVercelDigest": sys.argv[3],
  "xNowSize": int(sys.argv[4]),
  "contentLength": int(sys.argv[4]),
}))' "$b64" "$TEAM_ID" "$sha" "$size")"
  "$VERCEL_BIN" call-tool --name upload_file --arguments-json "$args" > /dev/null
  echo "  uploaded $rel (sha1 $sha, $size bytes)"
  python3 -c '
import json, sys
with open(sys.argv[1], "a") as f:
    f.write(json.dumps({"file": sys.argv[2], "sha": sys.argv[3], "size": int(sys.argv[4])}) + "\n")
' "$MANIFEST" "$rel" "$sha" "$size"
done

# Build the deployment request from the manifest.
DEPLOY_ARGS="$(python3 -c '
import json, sys
files = [json.loads(line) for line in open(sys.argv[1]) if line.strip()]
print(json.dumps({
  "teamId": sys.argv[2],
  "requestBody": {
    "name": sys.argv[3],
    "target": "production",
    "projectSettings": {"framework": "nextjs"},
    "files": files,
  },
}))' "$MANIFEST" "$TEAM_ID" "$PROJECT")"

echo "Creating production deployment for $PROJECT..."
"$VERCEL_BIN" call-tool --name create_deployment --arguments-json "$DEPLOY_ARGS"
echo "Done."
