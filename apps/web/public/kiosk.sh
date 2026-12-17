#!/bin/sh
# Makes a fresh Debian 13 (trixie, minimal, amd64) a Gospel Presenter kiosk (docs/kiosk.md, "The machine"): an
# unprivileged user logged in on tty1 runs cage, which runs the desktop app's AppImage in kiosk mode, full screen,
# started again whenever it quits. Served by the web app as /kiosk.sh, so one command fetches and runs it, once,
# after installing Debian with SSH and without a desktop (docs/kiosk.md, "Setting up a kiosk, step by step"):
#
#   wget -O kiosk.sh https://app.gospelpresenter.com/kiosk.sh && sudo sh kiosk.sh   # the kiosk talks to our cloud
#   sudo sh kiosk.sh --server https://...                                         # or to a server of the church's own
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

  sudo sh kiosk.sh                       the kiosk talks to Gospel Presenter's cloud
  sudo sh kiosk.sh --server https://...  or to a server of the church's own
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

[ "$(id -u)" = 0 ] || { echo 'Run as root (sudo sh kiosk.sh).' >&2; exit 1; }
# Root by `su -c` keeps the account's PATH, without the sbin folders where useradd, usermod and groupadd are (found on
# the ProDesk 2026-12-15: "usermod: not found").
PATH=/usr/local/sbin:/usr/sbin:/sbin:$PATH
export PATH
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
# The script's old name stays in the mark: a kiosk set up before it moved (2026-12-17) is still known as its own.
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
# Written by kiosk.sh: the kiosk's app, started again whenever it quits.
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
# No text from the firmware's logo to the app (Lars, 2026-12-15: "en väldigt clean upplevelse"). GRUB: no menu, no
# wait, and not its "Loading Linux …" lines, which Debian's 10_linux prints unless its quiet_boot, fixed in the file, is
# 1: 05_kiosk_linux runs a copy with it set and comes first, so its entry is the default even if a GRUB update makes
# 10_linux runnable again (10_linux is a conffile: edited, an update would stop for a question unattended-upgrades never
# answers). The kernel and systemd: nothing on the screen (loglevel=0, no status lines), everything still in the
# journal. GRUB stays (Debian's installer puts it there); systemd-boot would save little once the menu does not wait.
# In a chroot only the settings are written: update-grub needs the machine's /proc, /sys and /dev, and the image's own
# install runs it.
if [ -f /etc/default/grub ]; then
  sed -i 's/^GRUB_TIMEOUT=.*/GRUB_TIMEOUT=0/' /etc/default/grub
  grep -q '^GRUB_TIMEOUT_STYLE=' /etc/default/grub || echo 'GRUB_TIMEOUT_STYLE=hidden' >> /etc/default/grub
  sed -i 's/^GRUB_TIMEOUT_STYLE=.*/GRUB_TIMEOUT_STYLE=hidden/' /etc/default/grub
  sed -i 's/^GRUB_CMDLINE_LINUX_DEFAULT=.*/GRUB_CMDLINE_LINUX_DEFAULT="quiet splash loglevel=0 systemd.show_status=false rd.systemd.show_status=false udev.log_level=0 rd.udev.log_level=0 vt.global_cursor_default=0"/' /etc/default/grub
  if [ -f /etc/grub.d/10_linux ]; then
    cat > /etc/grub.d/05_kiosk_linux <<'GRUB'
#!/bin/sh
# Written by kiosk.sh: Debian's 10_linux with quiet_boot set, so GRUB prints nothing as it loads the kernel.
sed 's/^quiet_boot="0"$/quiet_boot="1"/' /etc/grub.d/10_linux | sh -s -- "$@"
GRUB
    chmod 755 /etc/grub.d/05_kiosk_linux
    chmod 644 /etc/grub.d/10_linux
  fi
  if running && command -v update-grub >/dev/null; then update-grub; fi
fi

echo '== Boot picture'
# Plymouth shows the logo on black from the kernel's start until cage takes the screen (Lars, 2026-12-15): no text,
# which would need fonts in the initramfs. The logo is the app's, sky blue, 240 px. The firmware's own logo before it
# is the machine's (docs/kiosk.md, "The machine").
apt-get install -y -q --no-install-recommends plymouth
THEME=/usr/share/plymouth/themes/gospel-presenter
mkdir -p "$THEME"
base64 -d > "$THEME/logo.png" <<'PNG'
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
PNG
cat > "$THEME/gospel-presenter.plymouth" <<'THEME'
[Plymouth Theme]
Name=Gospel Presenter
Description=The Gospel Presenter logo on black
ModuleName=script

[script]
ImageDir=/usr/share/plymouth/themes/gospel-presenter
ScriptFile=/usr/share/plymouth/themes/gospel-presenter/gospel-presenter.script
THEME
cat > "$THEME/gospel-presenter.script" <<'SCRIPT'
Window.SetBackgroundTopColor(0, 0, 0);
Window.SetBackgroundBottomColor(0, 0, 0);
logo = Sprite(Image("logo.png"));
logo.SetX(Window.GetX() + Window.GetWidth() / 2 - logo.GetImage().GetWidth() / 2);
logo.SetY(Window.GetY() + Window.GetHeight() / 2 - logo.GetImage().GetHeight() / 2);
SCRIPT
# The UHD 630's driver in the initramfs, so the logo shows as soon as the kernel starts, not once the disk is mounted.
grep -qx i915 /etc/initramfs-tools/modules 2>/dev/null || echo i915 >> /etc/initramfs-tools/modules
# The logo stays until cage draws over it: Plymouth leaves its last picture when it quits, and the login on tty1 writes
# nothing (.hushlogin: no message of the day, no "Last login"; agetty already skips the issue and the prompt).
mkdir -p /etc/systemd/system/plymouth-quit.service.d
cat > /etc/systemd/system/plymouth-quit.service.d/retain.conf <<'UNIT'
[Service]
ExecStart=
ExecStart=-/usr/bin/plymouth quit --retain-splash
UNIT
touch "$HOME_DIR/.hushlogin"
chown "$KIOSK_USER:$KIOSK_USER" "$HOME_DIR/.hushlogin"
# -R rebuilds the initramfs, where the theme and the driver must be; in a chroot only the setting: the image's install
# builds it.
if running; then plymouth-set-default-theme -R gospel-presenter; else plymouth-set-default-theme gospel-presenter; fi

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
