#!/bin/sh
# Makes a fresh Debian 13 (trixie, minimal, amd64) a Gospel Presenter kiosk (docs/kiosk.md, "The machine"): an
# unprivileged user logged in on tty1 runs cage, which runs the desktop app's AppImage in kiosk mode, full screen,
# started again whenever it quits. Run as root, once, after installing Debian with SSH and without a desktop:
#
#   sudo sh setup-debian.sh                       # the kiosk talks to our cloud
#   sudo sh setup-debian.sh --server https://...  # or to a server of the church's own
#
# Also runs in a chroot that is to become an image: what needs a running systemd is then left to the first boot.
# The BIOS is set by hand, docs/kiosk.md lists the steps. Running it again updates the settings and keeps the app.
set -eu

KIOSK_USER=kiosk
SERVER=
REPO=larsabrasha/GospelPresenter

usage() {
  cat <<'EOF'
Makes a fresh Debian 13 (amd64) a Gospel Presenter kiosk. Run as root:

  sudo sh setup-debian.sh                       the kiosk talks to Gospel Presenter's cloud
  sudo sh setup-debian.sh --server https://...  or to a server of the church's own
  --user NAME                                   the kiosk's user (default kiosk), made by this script

The BIOS is set by hand: docs/kiosk.md lists the steps.
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --server) SERVER=${2:?--server needs an address}; shift 2 ;;
    --user) KIOSK_USER=${2:?--user needs a name}; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $1 (try --help)" >&2; exit 2 ;;
  esac
done

[ "$(id -u)" = 0 ] || { echo 'Run as root (sudo sh setup-debian.sh).' >&2; exit 1; }
[ "$(dpkg --print-architecture)" = amd64 ] || { echo 'The AppImage is built for amd64 only.' >&2; exit 1; }
grep -q '^VERSION_CODENAME=trixie' /etc/os-release || echo 'Warning: written for Debian 13 (trixie); package names may differ.' >&2

# A running systemd, or a chroot (an image being made), where services are only enabled.
running() { [ -d /run/systemd/system ]; }

echo '== Packages'
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
# cage: the one-app Wayland compositor. libfuse2t64 and fuse3: what an AppImage mounts itself with, the library and
# fusermount (fuse3 has it, the library alone does not; found on the ProDesk 2026-12-15). intel-media-va-driver: video
# decoded by the UHD 630. PipeWire: sound over HDMI or DisplayPort. Fonts for slides whose theme names none it brings.
# unattended-upgrades: security updates, since no one logs in to apply them. timesyncd: the clock the codes run on.
apt-get install -y -q --no-install-recommends \
  ca-certificates curl cage libfuse2t64 fuse3 \
  intel-media-va-driver mesa-va-drivers libgl1-mesa-dri \
  pipewire pipewire-pulse wireplumber \
  fonts-noto-core fonts-noto-color-emoji \
  libnss3 libgtk-3-0t64 libasound2t64 libgbm1 libxss1 \
  unattended-upgrades systemd-timesyncd openssh-server

# The first line of the profile this script writes: how a run again knows the user is the kiosk's, made here.
MARK="# Written by setup-debian.sh (Gospel Presenter's kiosk); a run again writes it anew."

echo "== The user $KIOSK_USER"
if id "$KIOSK_USER" >/dev/null 2>&1; then
  # Never an account of a person's, nor root: it would be logged in without a password and its profile replaced.
  [ "$(id -u "$KIOSK_USER")" != 0 ] || { echo "$KIOSK_USER is root: name another --user." >&2; exit 2; }
  existing_home=$(getent passwd "$KIOSK_USER" | cut -d: -f6)
  head -n 1 "$existing_home/.bash_profile" 2>/dev/null | grep -qxF "$MARK" ||
    { echo "$KIOSK_USER is an account this script did not make: name another --user." >&2; exit 2; }
else
  # No password: it is only ever logged in automatically on tty1; Lars comes in over SSH with his own account.
  useradd --create-home --shell /bin/bash "$KIOSK_USER"
  passwd --lock "$KIOSK_USER" >/dev/null
  # Marked at once, so that a run again after a failure further on (a download) knows the user as its own.
  printf '%s\n' "$MARK" > "$(getent passwd "$KIOSK_USER" | cut -d: -f6)/.bash_profile"
fi
# The screen, the GPU's video decoding, the sound. Not input: cage gets the keyboard and mouse through logind's seat,
# and the group would let the user read every keyboard. A chroot lacks render, which systemd makes at the first boot:
# made here as a system group, which systemd then keeps and udev gives the device to.
for g in video render audio; do
  getent group "$g" >/dev/null || groupadd --system "$g"
  usermod -aG "$g" "$KIOSK_USER"
done
HOME_DIR=$(getent passwd "$KIOSK_USER" | cut -d: -f6)

echo '== The app'
# One file name whatever the version: the app updates itself in place (docs/desktop-app.md, "Updates"), so the
# file belongs to the kiosk's user. Downloaded only once; a run again keeps the copy that has updated itself.
APP="$HOME_DIR/Gospel-Presenter.AppImage"
if [ ! -s "$APP" ]; then
  # The newest published release with an AppImage, a stable one before any prerelease (the updater then keeps to
  # that channel): the web app's releases share the repository and carry none, so GitHub's "latest" may be one of
  # them. The list comes newest first; each field on a line of its own, a release's "prerelease" before its assets.
  asset=$(curl -fsSL "https://api.github.com/repos/$REPO/releases?per_page=30" | tr ',' '\n' |
    awk '/"prerelease":/ { pre = ($0 ~ /true/) }
      /"browser_download_url": *"[^"]*-x86_64\.AppImage"/ {
        sub(/.*"browser_download_url": *"/, ""); sub(/".*/, "")
        if (!pre && stable == "") stable = $0
        if (pre && prerelease == "") prerelease = $0
      }
      END { print (stable != "" ? stable : prerelease) }')
  [ -n "$asset" ] || { echo 'No release with an AppImage.' >&2; exit 1; }
  echo "Downloading $asset"
  curl -fsSL --retry 3 -o "$APP.part" "$asset"
  mv "$APP.part" "$APP"
fi
chmod 755 "$APP"
chown "$KIOSK_USER:$KIOSK_USER" "$APP"

echo '== Started on tty1'
# Logged in on tty1 without a password; the login shell starts cage (below). Only tty1: the other consoles stay
# ordinary logins, for a keyboard plugged in when the network is gone.
mkdir -p /etc/systemd/system/getty@tty1.service.d
cat > /etc/systemd/system/getty@tty1.service.d/autologin.conf <<EOF
[Service]
ExecStart=
ExecStart=-/sbin/agetty --autologin $KIOSK_USER --noclear --skip-login --nonewline --noissue %I \$TERM
EOF

# The app again within seconds whenever it quits: a crash, Starta om (LIVE-R59, which only quits under
# GP_KIOSK_SUPERVISED, as cage ends with its app) or an update installed as it quits. cage without -s: no switching
# to another console from the kiosk's keyboard. The loop is a program of its own that the login shell becomes
# (`exec`), and it ignores Ctrl+C, Ctrl+\ and Ctrl+Z: a keyboard plugged in finds no shell between two starts, and if
# the loop ends anyway the session ends, and tty1 logs in again into the loop. One start's log is kept, and the one
# before it, so a crash loop cannot fill the disk.
SERVER_LINE=
if [ -n "$SERVER" ]; then
  case "$SERVER" in http://*|https://*) ;; *) echo '--server takes an address that starts with https://' >&2; exit 2 ;; esac
  case "$SERVER" in *[\'\"\ ]*) echo '--server takes an address without quotes or spaces' >&2; exit 2 ;; esac
  SERVER_LINE="export GP_SERVER='$SERVER'"
fi
LOOP=/usr/local/lib/gospel-presenter-kiosk
cat > "$LOOP" <<EOF
#!/bin/sh
# Written by setup-debian.sh: the kiosk's app, started again whenever it quits.
trap '' INT QUIT TSTP
export GP_KIOSK_SUPERVISED=1
$SERVER_LINE
while :; do
  if [ -f "\$HOME/kiosk.log" ]; then mv -f "\$HOME/kiosk.log" "\$HOME/kiosk.log.1"; fi
  cage -- "$APP" --kiosk --ozone-platform=wayland >"\$HOME/kiosk.log" 2>&1
  sleep 2
done
EOF
chmod 755 "$LOOP"
cat > "$HOME_DIR/.bash_profile" <<EOF
$MARK
if [ "\$(tty)" = /dev/tty1 ] && [ -z "\${WAYLAND_DISPLAY:-}" ]; then
  exec $LOOP
fi
EOF
chown "$KIOSK_USER:$KIOSK_USER" "$HOME_DIR/.bash_profile"

echo '== Boot'
# No menu and no scrolling text: the GRUB menu's wait is 0, the kernel quiet. GRUB stays (Debian's installer puts it
# there); systemd-boot would save little once the menu does not wait. In a chroot only the settings are written:
# update-grub needs the machine's /proc, /sys and /dev, and the image's own install runs it.
if [ -f /etc/default/grub ]; then
  sed -i 's/^GRUB_TIMEOUT=.*/GRUB_TIMEOUT=0/' /etc/default/grub
  sed -i 's/^GRUB_CMDLINE_LINUX_DEFAULT=.*/GRUB_CMDLINE_LINUX_DEFAULT="quiet loglevel=3 vt.global_cursor_default=0"/' /etc/default/grub
  if running && command -v update-grub >/dev/null; then update-grub; fi
fi

echo '== Updates and the clock'
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
systemctl enable systemd-timesyncd ssh >/dev/null 2>&1 || true
if running; then
  systemctl daemon-reload
  echo 'Done. Restart (reboot) to start the kiosk: it shows six digits and a QR code to add it under Fasta utgångar.'
else
  echo 'Done (no running systemd: the services start at the first boot).'
fi
