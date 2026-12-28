#!/bin/sh
# Build the Lokarta distro image (Alpine 3.24 + Node 24 + the game app) as a
# compressed EROFS image, using Docker (linux/arm64) and the sibling
# unkernel checkout for its Alpine guest rootfs overlay. Writes a
# content-addressed distros/lokarta-<sha16>.erofs.zip plus manifest.json.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
unkernel="${UNKERNEL_DIR:-$HOME/git/exp2/unkernel-main}"
[ -d "$unkernel/guest/distro/alpine/rootfs" ] || { echo "missing unkernel checkout: $unkernel" >&2; exit 1; }
[ -d "$here/app" ] || { echo "missing browser/app; run npm run refresh-app" >&2; exit 1; }
mkdir -p "$here/distros"
rm -f "$here/distros/lokarta.erofs.tmp"
docker run --rm --platform linux/arm64 \
  -v "$here:/work" -v "$unkernel/guest/distro/alpine/rootfs:/unkernel-rootfs:ro" \
  -w /work alpine:3.24 sh -c '
set -e
apk add --no-cache curl tar ca-certificates erofs-utils >/dev/null
curl -fsSL -o /tmp/alpine.tar.gz https://dl-cdn.alpinelinux.org/alpine/v3.24/releases/aarch64/alpine-minirootfs-3.24.4-aarch64.tar.gz
rm -rf /rootfs && mkdir -p /rootfs
tar -xzf /tmp/alpine.tar.gz -C /rootfs --no-same-owner
cp -a /unkernel-rootfs/. /rootfs/
echo lokarta > /rootfs/usr/lib/kw-distro
# unkernel default user account (uid/gid 1000, no password, /bin/sh)
echo "user:x:1000:1000::/home/user:/bin/sh" >> /rootfs/etc/passwd
echo "user:x:1000:" >> /rootfs/etc/group
lastchg=$(awk -F: "\$1 == \"root\" { print \$3 }" /rootfs/etc/shadow)
echo "user:*:$lastchg:0:99999:7:::" >> /rootfs/etc/shadow
[ ! -f /rootfs/etc/gshadow ] || echo "user:!::" >> /rootfs/etc/gshadow
mkdir -p /rootfs/home/user/lokarta
cp -a /work/app/. /rootfs/home/user/lokarta/
echo "Welcome to Lokarta (in-browser). The server lives in /home/user/lokarta." > /rootfs/home/user/README
chown -R 1000:1000 /rootfs/home/user
chmod 700 /rootfs/home/user
cp /etc/resolv.conf /rootfs/etc/resolv.conf
chroot /rootfs /bin/sh -c "apk add --no-cache nodejs >/dev/null && node -v && rm -rf /var/cache/apk/* /tmp/*"
rm -f /rootfs/etc/resolv.conf
rm -rf /rootfs/var/cache/apk/* /rootfs/tmp/*
mkfs.erofs -L kwroot -zlz4hc,level=12 -C131072 /work/distros/lokarta.erofs.tmp /rootfs >/dev/null
'
hash=$(shasum -a 256 "$here/distros/lokarta.erofs.tmp" | cut -c1-16)
rm -f "$here"/distros/lokarta-*.erofs.zip
mv "$here/distros/lokarta.erofs.tmp" "$here/distros/lokarta-$hash.erofs.zip"
printf '{"distro":"lokarta-%s.erofs.zip"}\n' "$hash" > "$here/distros/manifest.json"
ls -lh "$here/distros/lokarta-$hash.erofs.zip" "$here/distros/manifest.json"
