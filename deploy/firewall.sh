#!/usr/bin/env bash
# Run once on joracle, as root. Keeps the container of Trap Ludo away from the VM itself, the
# other containers, the tailnet and the metadata service of Oracle. It can only open new
# connections to the public internet. Answers to the tunnel are not new, so the site works.
# The rules sit in mangle/PREROUTING because Tailscale accepts its traffic before DOCKER-USER.
# A second run changes nothing. Undo: `firewall.sh undo`.
set -euo pipefail
BRIDGE=br-trapludo
FILE=/etc/iptables/rules.v4

# Docker asks the DNS for its containers from the VM, so DNS needs no exception.
rules=()
for net in 10.0.0.0/8 100.64.0.0/10 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16; do
    rules+=("-i $BRIDGE -m conntrack --ctstate NEW -d $net -j DROP")
done
# The public address of the VM is not on the machine, and its own ports are closed above.

for rule in "${rules[@]}"; do
    # shellcheck disable=SC2086
    while iptables -w -t mangle -D PREROUTING $rule 2>/dev/null; do :; done
done
[ -e "$FILE.pre_trapludo" ] || cp -p "$FILE" "$FILE.pre_trapludo"
# Only our own lines change in the file: what Docker and Tailscale add at run time stays out.
sed -i "/-i $BRIDGE /d" "$FILE"
if [ "${1:-}" != undo ]; then
    lines=""
    for rule in "${rules[@]}"; do
        # shellcheck disable=SC2086
        iptables -w -t mangle -A PREROUTING $rule
        lines+="-A PREROUTING $rule\n"
    done
    awk -v lines="$lines" '/^\*mangle/ {m = 1} m && /^COMMIT/ {printf "%s", lines; m = 0} {print}' \
        "$FILE" > "$FILE.new"
    iptables-restore --test "$FILE.new"
    cat "$FILE.new" > "$FILE"
    rm "$FILE.new"
fi
iptables -w -t mangle -S PREROUTING
