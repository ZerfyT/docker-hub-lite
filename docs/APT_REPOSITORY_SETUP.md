# Setting Up an APT Repository / PPA for Docker Lite

This guide explains how to set up an **APT repository** or **Launchpad PPA** so Debian and Ubuntu users can install and update Docker Lite automatically using:
```bash
sudo apt update
sudo apt install docker-lite
```

---

## 🧭 Choosing the Right Approach

| Method | Best For | Pros | Cons |
| :--- | :--- | :--- | :--- |
| **1. GitHub Pages APT Repo** *(Recommended)* | Modern desktop apps (Tauri, Rust, Electron) | • 100% Free & automated in GitHub Actions<br>• Hosts the `.deb` files already built by CI<br>• No server or hosting fees | Requires generating a GPG key once |
| **2. Cloudsmith / PackageCloud** | Zero-maintenance hosted repo | • 1-line automated setup script for users<br>• Supports APT (`.deb`) and RPM (`.rpm`) | Requires free open-source plan account |
| **3. Canonical Launchpad PPA** | Traditional native Ubuntu packages | • Standard `add-apt-repository ppa:...`<br>• Hosted by Canonical | • **Very difficult for Tauri apps** because Launchpad builders strictly forbid network access during builds (Cargo crates and npm/bun packages must be manually vendored into a single multi-gigabyte source tarball) |

---

## 🚀 Method 1: Automated APT Repository via GitHub Pages (Recommended)

This method uses your existing `.deb` output from GitHub Actions and publishes a signed APT repository directly to a `gh-pages` branch on GitHub.

```
┌─────────────────────────┐
│ GitHub Actions Release  │ ──► Builds docker-lite_amd64.deb
└───────────┬─────────────┘
            ▼
┌─────────────────────────┐
│ Sign & Index (reprepro) │ ──► Signs Release, Packages, InRelease
└───────────┬─────────────┘
            ▼
┌─────────────────────────┐
│   GitHub Pages Repo     │ ──► https://zerfyt.github.io/docker-lite-apt
└─────────────────────────┘
```

### Step 1: Generate a GPG Signing Key
On your local Linux terminal, generate a GPG key for signing the repository:
```bash
gpg --full-generate-key
```
- Select: **(1) RSA and RSA**
- Key size: **4096**
- Validity: **0** (does not expire)
- Real name: `Docker Lite APT Repository`
- Email: your GitHub email or `noreply@github.com`
- Enter a passphrase (or leave blank if you prefer no passphrase for automated CI).

### Step 2: Export Keys
Find your Key ID:
```bash
gpg --list-secret-keys --keyid-format=long
```
Look for the `sec` line (e.g., `rsa4096/8A7B6C5D4E3F2A10` — the key ID is `8A7B6C5D4E3F2A10`).

Export the **Private Key** (for GitHub Actions):
```bash
gpg --armor --export-secret-keys YOUR_KEY_ID > private.key
```

Export the **Public Key** (for user installations):
```bash
gpg --armor --export YOUR_KEY_ID > public.key
```

### Step 3: Add Secrets to GitHub
1. In your GitHub repository, go to **Settings** → **Secrets and variables** → **Actions**.
2. Click **New repository secret**:
   - `APT_GPG_PRIVATE_KEY`: Paste the full contents of `private.key`.
   - `APT_GPG_PASSPHRASE`: Enter your key's passphrase (or leave empty if none was set).
3. Safely delete the local private key:
   ```bash
   rm private.key
   ```

### Step 4: Add the APT Repository Workflow
Add a GitHub Actions job (or separate file `.github/workflows/apt-repo.yml`) that triggers on new releases:

```yaml
name: Update APT Repository

on:
  release:
    types: [published]
  workflow_dispatch:

permissions:
  contents: write
  pages: write

jobs:
  apt-repo:
    runs-on: ubuntu-22.04
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Download release .deb asset
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          mkdir -p deb-packages
          gh release download ${{ github.ref_name }} --pattern "*.deb" --dir deb-packages

      - name: Deploy to APT Repository (GitHub Pages)
        uses: anton-yurchenko/git-release-apt-repo@v0.1.2
        with:
          repo-name: docker-lite
          github-token: ${{ secrets.GITHUB_TOKEN }}
          gpg-private-key: ${{ secrets.APT_GPG_PRIVATE_KEY }}
          gpg-passphrase: ${{ secrets.APT_GPG_PASSPHRASE }}
          file: deb-packages/*.deb
          branch: gh-pages
```

### Step 5: How Users Install via APT
Once deployed, users can install and receive automatic updates via standard `apt update`:
```bash
# 1. Download and trust the APT public key
curl -fsSL https://zerfyt.github.io/docker-lite-apt/public.key | sudo gpg --dearmor -o /etc/apt/keyrings/docker-lite.gpg

# 2. Add the repository to sources
echo "deb [signed-by=/etc/apt/keyrings/docker-lite.gpg] https://zerfyt.github.io/docker-lite-apt stable main" | sudo tee /etc/apt/sources.list.d/docker-lite.list

# 3. Update and install
sudo apt update
sudo apt install docker-lite
```

---

## ☁️ Method 2: Free Managed Hosted Repo (Cloudsmith)

Cloudsmith provides free hosted package repositories for open-source software with zero maintenance.

1. Create a free account at [cloudsmith.com](https://cloudsmith.com).
2. Create an open-source repository named `docker-lite`.
3. In GitHub Actions, add a single step to push your built `.deb`:
   ```yaml
   - name: Push to Cloudsmith APT
     if: startsWith(github.ref, 'refs/tags/v')
     uses: cloudsmith-io/action@master
     with:
       api-key: ${{ secrets.CLOUDSMITH_API_KEY }}
       command: 'push'
       format: 'deb'
       owner: 'your-org'
       repo: 'docker-lite'
       distro: 'any-distro'
       release: 'any-version'
       file: 'src-tauri/target/release/bundle/deb/*.deb'
   ```
4. Users install with Cloudsmith's automated 1-line script:
   ```bash
   curl -1sLf 'https://dl.cloudsmith.io/public/your-org/docker-lite/setup.deb.sh' | sudo -E bash
   sudo apt install docker-lite
   ```

---

## 🏛️ Method 3: Canonical Launchpad PPA

If you specifically want a `ppa:username/docker-lite` repository hosted on Canonical's Launchpad infrastructure:

### Prerequisites & Limitations
> [!IMPORTANT]
> Canonical Launchpad builders build packages **strictly from source in an isolated environment without internet access**. Because Tauri apps require downloading npm/bun modules and Cargo crates during compilation, you must vendor all Rust dependencies (`cargo vendor`) and all Node dependencies into the source package tarball before uploading.

### Steps to Set Up Launchpad PPA:
1. **Create an Ubuntu One / Launchpad Account**:
   - Register at [launchpad.net](https://launchpad.net).
2. **Add Your OpenPGP Key to Launchpad**:
   - Go to `launchpad.net/~your-username` → **OpenPGP keys**.
   - Paste the fingerprint of your public GPG key and confirm the verification email.
3. **Sign the Ubuntu Code of Conduct**:
   - Follow the instructions on Launchpad to sign the Code of Conduct with your GPG key.
4. **Create a PPA**:
   - Go to `launchpad.net/~your-username/+create-ppa`.
   - Name: `docker-lite`
   - Display name: `Docker Lite PPA`
5. **Install Debian packaging tools locally**:
   ```bash
   sudo apt install devscripts build-essential debhelper dput
   ```
6. **Configure `~/.dput.cf`**:
   ```ini
   [my-ppa]
   fqdn = ppa.launchpad.net
   method = ftp
   incoming = ~your-username/ubuntu/docker-lite/
   login = anonymous
   ```
7. **Build and Upload the Source Package**:
   ```bash
   # From the debian package source directory:
   debuild -S -sa -kYOUR_GPG_KEY_ID
   dput my-ppa ../docker-lite_0.2.2-1_source.changes
   ```
8. **User Installation via PPA**:
   Once Launchpad builds the binaries:
   ```bash
   sudo add-apt-repository ppa:your-username/docker-lite
   sudo apt update
   sudo apt install docker-lite
   ```
