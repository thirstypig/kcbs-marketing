#!/usr/bin/env bash
# Before switching thejudgetool.com's nameservers to Cloudflare, prove Cloudflare's copy
# of the DNS records matches what is live today. Read-only: it only runs DNS lookups.
#
#   bash scripts/dns-compare.sh <cloudflare-nameserver> [extra "name TYPE" ...]
#   e.g. bash scripts/dns-compare.sh ada.ns.cloudflare.com "shop CNAME"
#
# Compares each record as served by the CURRENT nameservers with the same record as
# served by the Cloudflare nameserver. Exit 0 only if every one matches.
set -uo pipefail
DOMAIN=thejudgetool.com
NEW=${1:?usage: dns-compare.sh <cloudflare-nameserver> [\"name TYPE\" ...]}; shift
OLD=$(dig +short NS "$DOMAIN" | grep -v cloudflare | head -1)
[ -n "$OLD" ] || { echo "Current nameservers are already Cloudflare's; nothing to compare."; exit 0; }

# Every record known to exist on 2026-12-17 (found by lookup; the Squarespace DNS
# panel is the full list: add anything else from it as an extra argument).
RECORDS=(
  "@ A" "@ AAAA" "@ MX" "@ TXT" "@ CAA"
  "www CNAME" "marketing CNAME"
  "app CNAME" "_railway-verify.app TXT"
  "mailo._domainkey TXT" "_dmarc TXT"
  "$@"
)
norm() { sed 's/" "//g; s/"//g' | sort; }   # long TXT values may be split differently
fail=0
printf '%-28s %-6s %s\n' NAME TYPE RESULT
for r in "${RECORDS[@]}"; do
  read -r name type <<<"$r"
  host=$DOMAIN; [ "$name" != "@" ] && host="$name.$DOMAIN"
  a=$(dig +short "$type" "$host" @"$OLD" | norm)
  b=$(dig +short "$type" "$host" @"$NEW" | norm)
  if [ "$a" = "$b" ]; then
    printf '%-28s %-6s %s\n' "$name" "$type" "$([ -n "$a" ] && echo same || echo 'same (none on either)')"
  else
    fail=1
    printf '%-28s %-6s %s\n' "$name" "$type" "DIFFERENT"
    printf '   now:        %s\n' "$(echo ${a:-<none>} | cut -c1-90)"
    printf '   cloudflare: %s\n' "$(echo ${b:-<none>} | cut -c1-90)"
  fi
done
echo
[ "$fail" = 0 ] && echo "All records match. Safe to switch nameservers." || { echo "Fix the DIFFERENT records in Cloudflare before switching nameservers."; exit 1; }
