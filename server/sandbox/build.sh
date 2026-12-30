set -e
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q --no-install-recommends podman crun netavark aardvark-dns uidmap fuse-overlayfs python3-venv nftables catatonit
cd /opt/caban-agent/sandbox
nice -n 15 ionice -c3 podman build -t caban-sandbox:1.73.1 .
podman images; df -h /; echo BUILD-OK
