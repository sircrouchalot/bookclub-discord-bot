# Running the bot on Proxmox

This sets the bot up in its own Debian container. The bot only makes outgoing connections, so no ports need to be opened.

**Only run one copy at a time.** Two copies with the same token both answer every command. Stop the old one before step 5.

The bot still needs a MySQL 8 database until the move to SQLite (`UPGRADE_PLAN.md`, task 3.6). The container has to be able to reach it.

## 1. Create the container

In the Proxmox shell, find the current Debian 13 template and download it:

```sh
pveam update
pveam available --section system | grep debian-13
pveam download local debian-13-standard_13.1-2_amd64.tar.zst   # use the name from the list
```

Create the container. Change `120` if that ID is taken, the template name to match, and `local-lvm` and `vmbr0` if your storage or network bridge have other names:

```sh
pct create 120 local:vztmpl/debian-13-standard_13.1-2_amd64.tar.zst \
  --hostname bookclub-bot --unprivileged 1 --features nesting=1 \
  --cores 1 --memory 512 --swap 512 --rootfs local-lvm:8 \
  --net0 name=eth0,bridge=vmbr0,ip=dhcp --onboot 1 --start 1
pct enter 120
```

Use local storage for the disk, not a network share. If Debian 13 isn't in the list or won't start, your Proxmox version may be too old for it; the Debian 12 template works the same way.

Everything from here on runs inside the container, as root.

## 2. Install Node.js 24

```sh
apt update && apt full-upgrade -y && apt install -y curl git ca-certificates nano
curl -fsSL https://deb.nodesource.com/setup_24.x -o /tmp/setup_node.sh
bash /tmp/setup_node.sh && apt install -y nodejs
node --version   # v24.10 or newer
```

## 3. Install the bot

```sh
git clone https://github.com/sircrouchalot/bookclub-discord-bot /opt/bookclub-bot
cd /opt/bookclub-bot
npm ci --omit=dev
useradd --system --no-create-home --shell /usr/sbin/nologin bookclub
install -m 640 -o root -g bookclub /dev/null .env.prod
nano .env.prod
```

Fill in `.env.prod`, one `NAME=value` per line. Put values containing `#` or spaces in single quotes:

```
DISCORD_TOKEN=
CLIENT_ID=
DB_HOST=
DB_PORT=3306
DB_NAME=
DB_USER=
DB_PASS=
```

The bot runs as the `bookclub` user, which can read these files but not change them.

## 4. Prepare the database and commands

Back up the database first, then:

```sh
npm run migrate
npm run deploy:commands
```

## 5. Start it

```sh
cp deploy/bookclub-bot.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now bookclub-bot
journalctl -u bookclub-bot -f
```

It's working when the log says `Logged in as …`. Try `/suggest` in Discord, then press Ctrl+C to leave the log. After a crash it restarts within 2 minutes.

## Updating

```sh
cd /opt/bookclub-bot
systemctl stop bookclub-bot
git pull --ff-only
npm ci --omit=dev
npm run migrate
npm run deploy:commands
systemctl start bookclub-bot
```

If `deploy/bookclub-bot.service` changed, repeat the `cp` and `daemon-reload` from step 5 before starting. Every month or so, run `apt update && apt full-upgrade -y` too.

## Backups

In Proxmox, go to **Datacenter → Backup → Add**, choose this container, and set a daily schedule and how many backups to keep. Proxmox keeps every backup unless you set a limit. Save them somewhere other than the disk the container is on.

This doesn't cover the MySQL database unless it runs in this container, so back that up separately until the move to SQLite.
