#!/usr/bin/env bash
# Nightly backup: database + uploaded files -> encrypted -> Backblaze B2 (Toronto).
#
# Runs from .github/workflows/backup.yml. Everything sensitive comes from
# GitHub secrets. Files are encrypted with `age` BEFORE they leave the
# runner, so B2 only ever holds ciphertext. The matching private key stays
# offline with the owner (see docs/backup.md).
#
# Required env:
#   SUPABASE_DB_URL         Postgres connection string (session pooler)
#   SUPABASE_S3_ENDPOINT    Storage S3 endpoint, e.g. https://<ref>.supabase.co/storage/v1/s3
#   SUPABASE_S3_REGION      e.g. ca-central-1
#   SUPABASE_S3_KEY_ID, SUPABASE_S3_SECRET   Storage S3 access key (read is enough)
#   BACKUP_AGE_RECIPIENT    age public key (age1...)
#   B2_APPLICATION_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET
# Test-only env:
#   FILES_FROM_DIR          copy files from this folder instead of Supabase Storage
#   B2_DRY_RUN=1            stop before uploading
set -euo pipefail

need() { for v in "$@"; do [[ -n "${!v:-}" ]] || { echo "Missing $v" >&2; exit 1; }; done; }
need SUPABASE_DB_URL BACKUP_AGE_RECIPIENT
[[ "${B2_DRY_RUN:-}" == 1 ]] || need B2_APPLICATION_KEY_ID B2_APPLICATION_KEY B2_BUCKET
[[ -n "${FILES_FROM_DIR:-}" ]] || need SUPABASE_S3_ENDPOINT SUPABASE_S3_REGION SUPABASE_S3_KEY_ID SUPABASE_S3_SECRET
[[ "$BACKUP_AGE_RECIPIENT" == age1* ]] || { echo "BACKUP_AGE_RECIPIENT must be an age public key (age1...)" >&2; exit 1; }

stamp=$(date -u +%Y-%m-%dT%H%MZ)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
umask 077
mkdir -p "$work/files" "$work/out"

echo "== Database dump"
pg_dump "$SUPABASE_DB_URL" --format=custom --compress=9 --file="$work/db.dump"
# A dump of a real project is never this small; catch a silent failure.
size=$(stat -c %s "$work/db.dump")
(( size > 4096 )) || { echo "Database dump is only $size bytes; refusing to continue" >&2; exit 1; }
pg_restore --list "$work/db.dump" > "$work/db.toc"
tables=$(grep -c " TABLE DATA " "$work/db.toc" || true)
echo "   $size bytes, $tables tables with data"

echo "== Uploaded files"
if [[ -n "${FILES_FROM_DIR:-}" ]]; then
  cp -R "$FILES_FROM_DIR/." "$work/files/"
else
  # Supabase Storage needs these off with newer AWS CLIs.
  AWS_ACCESS_KEY_ID="$SUPABASE_S3_KEY_ID" AWS_SECRET_ACCESS_KEY="$SUPABASE_S3_SECRET" \
  AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required \
    aws s3 sync "s3://documents" "$work/files/documents" \
      --endpoint-url "$SUPABASE_S3_ENDPOINT" --region "$SUPABASE_S3_REGION" --only-show-errors
fi
nfiles=$(find "$work/files" -type f | wc -l)
tar -C "$work" -cf "$work/files.tar" files
echo "   $nfiles files"

echo "== Encrypt"
for f in db.dump files.tar; do
  age -r "$BACKUP_AGE_RECIPIENT" -o "$work/out/$f.age" "$work/$f"
done
{
  echo "created_utc=$stamp"
  echo "db_bytes=$size"
  echo "db_tables_with_data=$tables"
  echo "files=$nfiles"
  (cd "$work" && sha256sum db.dump files.tar)
} > "$work/out/manifest.txt"
ls -l "$work/out"

if [[ "${B2_DRY_RUN:-}" == 1 ]]; then
  echo "Dry run: not uploading."
  [[ -n "${DRY_RUN_KEEP:-}" ]] && cp -R "$work/out/." "$DRY_RUN_KEEP/"
  exit 0
fi

echo "== Upload to B2 ($B2_BUCKET/daily/$stamp/)"
# Retention comes from the bucket's default Object Lock setting, so the key
# used here needs no delete or retention rights.
for f in manifest.txt db.dump.age files.tar.age; do
  b2 file upload --no-progress "$B2_BUCKET" "$work/out/$f" "daily/$stamp/$f" > /dev/null
done
b2 ls "b2://$B2_BUCKET/daily/$stamp/"
echo "Backup done: daily/$stamp"
