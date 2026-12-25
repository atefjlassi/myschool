# Put MySchool online for free with GitHub

GitHub Codespaces gives you a small Linux machine in the browser. It is included in your GitHub account: no server to rent. MySchool runs on it, and GitHub gives it a public `https` address.

> **For tests and demos only.** Use invented names, never a real child, parent or phone number. There are no backups, and the machine stops by itself. For a site that is always online, see [the test server guide](test-server.md).

| What is free each month (GitHub Free) | What it means here |
|---|---|
| 120 core-hours | about **60 hours** of a 2-core machine |
| 15 GB of storage | counted also while the machine is stopped |

GitHub says that without a payment method the use is **blocked** at the limit, so nothing is charged. It starts again the next month. Source: [GitHub billing page](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces).

## 1. Create the machine

1. Open <https://github.com/atefjlassi/myschool>.
2. Click **Code** → tab **Codespaces** → **…** → **New with options**.
3. Choose:

| Field | Choose |
|---|---|
| Branch | the one that contains `deploy/test` (`main` after the merge) |
| Region | Europe West |
| Machine type | **2-core** (8 GB of memory) |

4. Click **Create codespace**. An editor opens in the browser, with a terminal at the bottom.

## 2. Start MySchool

In that terminal, one command after the other:

```bash
cd deploy/test
```

```bash
./myschool.sh setup codespaces
```

```bash
./myschool.sh start
```

The first start builds everything: count 10 to 30 minutes. At the end it shows the address, the test users and **one new password**. To see them again: `./myschool.sh users`.

## 3. Open the site

1. Wait until `./myschool.sh status` shows `healthy` for `backend`.
2. Open the address shown by the script. It ends with `-8000.app.github.dev`. If GitHub shows a warning page first, check the address and continue.
3. Sign in as `owner.a@myschool.local`.

Only you can open it at first, with your GitHub account. **To show it to another person:** tab **Ports** → right click on port `8000` → **Port Visibility** → **Public**. Leave the protocol on **HTTP**: the public address is `https` anyway.

Everyone who has the address then sees the sign-in page. Give the password only to people you trust. Do not make another port public.

## Every day

| I want to | What to do |
|---|---|
| Stop, and save the free hours | <https://github.com/codespaces> → **…** → **Stop codespace** |
| Start again | open the codespace from the same page, then `cd deploy/test` and `./myschool.sh resume` |
| Show it again to other people | make port `8000` **Public** again: GitHub makes it private at each restart |
| Take the newest version of the code | `./myschool.sh update` |
| Read the last messages | `./myschool.sh logs backend` |
| Read the e-mails | the address of the site + `/mail`: user `test`, same password |
| Delete the test data | `./myschool.sh erase`, then `setup codespaces` and `start` |
| Remove everything | <https://github.com/codespaces> → **…** → **Delete** |

## Good to know

- The machine stops after **30 minutes** without activity in the editor. During a demo, keep the editor open and use it from time to time. GitHub also stops it after 12 hours.
- A codespace that you do not use for **30 days** is deleted, with its data.
- The address stays the same until you delete the codespace.

## When something does not work

| Problem | What to do |
|---|---|
| The address shows a GitHub sign-in or error 404 | the port is private: see step 3 |
| Error 502 | MySchool is still starting, or stopped: `./myschool.sh status`, then `./myschool.sh resume` |
| `backend` is not `healthy` after 5 minutes | `./myschool.sh logs backend` |
| No space left | `docker system df`, then `docker builder prune` |
| The codespace does not start | the free hours of the month are used: <https://github.com/settings/billing> |
