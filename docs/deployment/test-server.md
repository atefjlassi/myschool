# Put a free test version of MySchool online

One small Linux server runs everything: screens, server, sign-in, database and a test mailbox. The files are in [`deploy/test/`](../../deploy/test/).

**No bank card?** Use [GitHub Codespaces](github-codespaces.md): free, but not always online.

> **For tests only.** Use invented names, never a real child, parent or phone number. There are no backups. Real schools need another setup: see [Before real schools](#before-real-schools).

| You need | Cost |
|---|---|
| An Oracle Cloud account ("Always Free") | free, a bank card is usually asked |
| A DuckDNS address, for example `my-school.duckdns.org` | free |
| About one hour | |

## 1. Create the server (Oracle Cloud)

1. Create an account on <https://www.oracle.com/cloud/free/>. **Choose the home region with care**: it cannot be changed. Take one near Tunisia (Marseille, Paris, Milan).
2. Menu → **Compute** → **Instances** → **Create instance**.

| Field | Choose |
|---|---|
| Image | Canonical Ubuntu 24.04 (the version for Arm, `aarch64`) |
| Shape | Ampere, `VM.Standard.A1.Flex`, **2 OCPU and 12 GB** |
| Network | Create a new network with a public subnet; "Assign a public IPv4 address" on |
| SSH keys | "Generate a key pair", then **download the private key** and keep it safe |
| Boot volume | 100 GB |

3. Check that the page says **"Always Free-eligible"** before you click "Create". Note the **public IP address**.
4. If it says "Out of capacity", try again later or in another availability domain.

### Open the web ports
On the page of the instance: click its **subnet** → its **security list** → **Add ingress rules**. Add two rules:

| Source | Protocol | Destination port |
|---|---|---|
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |

Do not open any other port.

## 2. Get a free address (DuckDNS)

1. Sign in on <https://www.duckdns.org>.
2. Add a name, for example `my-school`. Put the **public IP address** of the server in "current ip" and click "update ip".

## 3. Prepare the server

Connect from your computer (PowerShell). Use the path of your key and your IP address:

```powershell
ssh -i C:\path\to\your-key.key ubuntu@YOUR_IP
```

Then, on the server, copy these commands one after the other.

Docker:

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu
```

More memory for the build:

```bash
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Leave with `exit`, then connect again: the server now lets you use Docker.

### Let the server read the code
The repository is private. The server gets its own key, which can only read:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ''
cat ~/.ssh/id_ed25519.pub
```

On GitHub: the repository → **Settings** → **Deploy keys** → **Add deploy key**. Paste the line. Do **not** tick "Allow write access". Then:

```bash
git clone git@github.com:atefjlassi/myschool.git
cd myschool/deploy/test
```

## 4. Start MySchool

```bash
./myschool.sh setup my-school.duckdns.org
./myschool.sh start
```

The first start builds everything and takes a while (10 to 30 minutes). At the end it shows the address, the test users and **one new password**. You can see them again with `./myschool.sh users`.

Open `https://my-school.duckdns.org` and check:

1. Sign in as `owner.a@myschool.local`.
2. Tarifs → create the prices and activate them.
3. Paiements → record a payment, then print the receipt in French and in Arabic.

The banner "Votre abonnement expire…" is part of the test data. To remove it, sign in as `admin@myschool.local`, open the organization and choose a later date.

## Every day

| I want to | Command (in `myschool/deploy/test`) |
|---|---|
| Take the newest version of the code | `./myschool.sh update` |
| See what is running | `./myschool.sh status` |
| Read the last messages | `./myschool.sh logs backend` |
| Stop, and keep the data | `./myschool.sh stop` |
| Start again after a stop | `./myschool.sh resume` |
| Delete everything and start again | `./myschool.sh erase`, then `setup` and `start` |

E-mails (invitations, forgotten password) never leave the server. Read them at `https://my-school.duckdns.org/mail`: user `test`, same password.

## When something does not work

| Problem | What to do |
|---|---|
| The site does not open | Check the two port rules (step 1) and the IP address in DuckDNS (step 2) |
| "Not secure", or no certificate | `./myschool.sh logs caddy`. Ports 80 and 443 must be open before the first start |
| `backend` is not "healthy" | Wait 3 minutes, then `./myschool.sh logs backend` |
| The build stops with "Killed" | Not enough memory: check the swap with `free -h` |
| The server disappeared | Oracle can take back a free server that does almost nothing for 7 days. Create it again: same steps |

## What is protected

- New passwords and keys are made on the server by `setup`. They are in `server.env`, readable by you only, and never in Git. The development passwords of the repository are not used.
- Only the web ports are open. The database, the Java server and the administration of the sign-in cannot be reached from the internet.
- Search engines are asked not to list the site.
- Everyone who knows the password can see and change the test data. Give it only to people you trust.

## Before real schools

This setup is not enough for real data. Still to do: an answer from counsel about where the data of children may be stored (INPDP), a paid server, backups in another place and a tested restore, real e-mails (Brevo), monitoring, and a realm without test users.

Google Cloud works the same way if Oracle has no free server: a machine `e2-standard-2` with Ubuntu 24.04 (x86), ports 80 and 443 open, paid by the 90-day trial credit. Delete it before the trial ends.

OVHcloud Tunisia also works, and is paid in dinars: a VPS with 8 GB of memory and Ubuntu 24.04 (x86). Check the price on their site before you order. Skip step 1 and use the address and the key of that server. If its user is not `ubuntu`, change the name in the commands.
