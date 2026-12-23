#!/bin/sh
# Read-only checks on the authorized host. Keep output private.
set -u
grep '^PRETTY_NAME=' /etc/os-release
uname -m
nproc
free -h
df -h /
uptime
command -v nvidia-smi >/dev/null && nvidia-smi --query-gpu=name,memory.total --format=csv
command -v lspci >/dev/null && lspci | grep -Ei 'VGA|3D controller|Display controller'
git --version
python3 --version
command -v nginx >/dev/null && nginx -v
systemctl is-active docker
if command -v docker >/dev/null; then
  docker --version
  docker compose version
  docker image ls --format '{{.Repository}}:{{.Tag}} {{.Size}}'
  docker ps --format '{{.Names}} {{.Image}} {{.Status}}'
  docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}'
fi
ss -lntpH | awk '{sub(/.*:/,"",$4); print $4, $6}'
ps -eo comm | grep -Ei 'ragflow|ollama|vllm|llama|embedding'
test -d "$HOME/hemodialysis-education-platform" && echo 'Project directory exists'
for host in github.com registry-1.docker.io registry.npmjs.org pypi.org; do
  curl -sS -o /dev/null --max-time 8 -w "$host %{http_code}\n" "https://$host/"
done
