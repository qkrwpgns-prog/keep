#!/usr/bin/env bash
# 주간 백업 풀기: 암호를 풀고 schema.sql·data.sql을 폴더에 꺼낸다(DB에 바로 넣지는 않음).
# 사용: BACKUP_PASSPHRASE='...' scripts/restore-backup.sh keep-db-20261206.tar.gz.gpg
# 실제 복구(새 DB에 넣기)는 README '데이터 백업과 복구'의 순서를 따른다.
set -euo pipefail
file="${1:-}"
[ -f "$file" ] || { echo "백업 파일(.tar.gz.gpg)을 지정해 주세요"; exit 1; }
[ -n "${BACKUP_PASSPHRASE:-}" ] || { echo "BACKUP_PASSPHRASE 환경 변수에 백업 암호를 넣어 주세요"; exit 1; }
sum="${file%.tar.gz.gpg}.sha256"
if [ -f "$sum" ]; then (cd "$(dirname "$file")" && sha256sum -c "$(basename "$sum")") || { echo "체크섬이 맞지 않아요. 파일이 손상됐을 수 있어요"; exit 1; }; fi
out="restore-$(basename "${file%.tar.gz.gpg}")"
mkdir -p "$out"
gpg --batch --yes --pinentry-mode loopback --passphrase "$BACKUP_PASSPHRASE" -d "$file" | tar -xzf - -C "$out"
echo "풀었어요: $out/"
ls -la "$out"
