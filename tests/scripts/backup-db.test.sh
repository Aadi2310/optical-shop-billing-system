#!/usr/bin/env bash
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
mock_bin="$scratch/bin"
backup_dir="$scratch/backups"
mkdir -p "$mock_bin"

cat > "$mock_bin/docker" <<'MOCK_DOCKER'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${MOCK_DOCKER_FAIL:-0}" == 1 ]]; then exit 17; fi
printf 'optical bill data'
MOCK_DOCKER

cat > "$mock_bin/age" <<'MOCK_AGE'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${MOCK_AGE_FAIL:-0}" == 1 ]]; then cat >/dev/null; exit 18; fi
tr '[:lower:]' '[:upper:]'
MOCK_AGE
chmod +x "$mock_bin/docker" "$mock_bin/age"

run_backup() {
  PATH="$mock_bin:$PATH" BACKUP_DIR="$backup_dir" BACKUP_AGE_RECIPIENT='age1testrecipient' \
    MOCK_DOCKER_FAIL="${MOCK_DOCKER_FAIL:-0}" MOCK_AGE_FAIL="${MOCK_AGE_FAIL:-0}" \
    bash "$repo_root/scripts/backup-db.sh"
}

count_archives() { find "$backup_dir" -maxdepth 1 -type f -name 'optical-billing-*.dump.age' | wc -l; }
count_partial_files() { find "$backup_dir" -maxdepth 1 -type f -name '.optical-billing-backup.*' | wc -l; }

run_backup
[[ "$(count_archives)" -eq 1 ]]
archive=$(find "$backup_dir" -maxdepth 1 -type f -name 'optical-billing-*.dump.age' -print -quit)
[[ "$(cat "$archive")" == 'OPTICAL BILL DATA' ]]
if [[ "$(uname -s)" != MINGW* && "$(uname -s)" != MSYS* ]]; then
  [[ "$(stat -c '%a' "$archive")" == '600' ]]
fi

if MOCK_DOCKER_FAIL=1 run_backup; then
  echo 'Expected a failed pg_dump to fail the backup.' >&2
  exit 1
fi
[[ "$(count_archives)" -eq 1 ]]
[[ "$(count_partial_files)" -eq 0 ]]

if MOCK_AGE_FAIL=1 run_backup; then
  echo 'Expected a failed age process to fail the backup.' >&2
  exit 1
fi
[[ "$(count_archives)" -eq 1 ]]
[[ "$(count_partial_files)" -eq 0 ]]

echo 'Backup script atomic-write checks passed.'
