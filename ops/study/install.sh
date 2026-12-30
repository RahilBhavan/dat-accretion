#!/bin/bash
# Install the current, reviewed study runtime without relying on the checkout at run time.
set -eu
umask 077
cd "$(dirname "$0")/../.."
python=$(${PYTHON:-python3} -c 'import os, sys; assert sys.version_info >= (3,12); print(os.path.realpath(sys.executable))')
base="$HOME/.local/share/dat-accretion/study-2027"
units="$HOME/.config/systemd/user"
hash=$("$python" -c 'from dat.study_capture import version; print(version())')
runtime="$base/code/$hash"
mkdir -p "$runtime/dat" "$runtime/docs" "$HOME/.local/bin" "$units"
for file in dat/{__init__,study,study_capture,study_verify,observation,edgar,parse_mstr,parse_bmnr}.py docs/research-protocol.md; do
    install -m600 "$file" "$runtime/$file"
done
(
    cd "$runtime"
    "$python" -c 'from dat.study_capture import version; import sys; assert version() == sys.argv[1]' "$hash"
)
cat > "$base/launcher.tmp" <<SCRIPT
#!/bin/bash
set -eu
cd "$runtime"
exec "$python" -E -s -m dat.study_capture "\$@"
SCRIPT
install -m700 "$base/launcher.tmp" "$HOME/.local/bin/dat-study"
install -m600 ops/study/dat-study.{service,timer} ops/study/dat-study-alert.service "$units"
systemctl --user daemon-reload
systemctl --user enable --now dat-study.timer
systemctl --user start dat-study.service
systemctl --user list-timers dat-study.timer
