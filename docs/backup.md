# LedgerRoll nightly backup

Every night at about 3:17 AM (BC time) a GitHub Actions job copies the
whole database and every uploaded file to a Backblaze B2 bucket in Toronto.

- **Encrypted before it leaves GitHub** with `age`. B2 only holds ciphertext.
  The private key is kept offline by the owner. Without it a backup cannot be
  read, so keep two copies (password manager + printed or USB in a safe place).
- **Can't be deleted for 30 days.** The bucket has Object Lock with a 30-day
  default retention, and the B2 key the job uses cannot delete files.
- **At most one day lost.** Any of the last 30 nights can be restored.
- GitHub emails you if a nightly run fails.

## One-time setup (about 15 minutes)

### 1. Make the encryption key (on your Mac)
```
brew install age
age-keygen -o propixel-backup-key.txt
```
It prints `Public key: age1...`. That public key goes in GitHub. The file
`propixel-backup-key.txt` is the private key: store it in your password manager
and one offline place. **Never put it in GitHub, B2, or a chat.**

### 2. Backblaze B2
1. Sign up at backblaze.com and choose the **CA East (Toronto)** region when asked. The region can't be changed later.
2. Buckets → Create a Bucket: name e.g. `propixel-backup-<random>`, **Private**,
   Default Encryption **Enable**, **Object Lock Enable**.
3. Open the bucket's Object Lock settings: default retention **Compliance, 30 days**.
4. Lifecycle Settings → Custom: files with prefix `daily/`, hide after **31 days**, delete **1 day** after hiding.
5. Application Keys → Add a New Application Key: only this bucket, **Read and Write**.
   Copy the keyID and applicationKey (shown once).

### 3. Supabase
1. Project Settings → Database → Connection string → **Session pooler** (URI). Put your database password in it.
2. Storage → Settings → S3 Connection: copy the **Endpoint**, then create an access key.
   This key can read all files, so it lives only in GitHub secrets.

### 4. GitHub
Repo → Settings → Secrets and variables → Actions.

Secrets: `SUPABASE_DB_URL`, `SUPABASE_S3_ENDPOINT`, `SUPABASE_S3_KEY_ID`,
`SUPABASE_S3_SECRET`, `BACKUP_AGE_RECIPIENT` (the `age1...` public key),
`B2_APPLICATION_KEY_ID`, `B2_APPLICATION_KEY`, `B2_BUCKET`.

Variables tab: `BACKUP_ENABLED` = `true`.

Then Actions → Nightly backup → **Run workflow** once and check it goes green.

## Restoring

1. In B2, download `daily/<date>/db.dump.age` and `files.tar.age`.
2. Decrypt: `age -d -i propixel-backup-key.txt -o db.dump db.dump.age` (same for files).
3. Check `manifest.txt`: `shasum -a 256 db.dump files.tar` must match.
4. Database: restore into a **new** Supabase project (or a scratch Postgres) with
   `pg_restore --no-owner -d "<connection string>" db.dump`, then copy back only
   the rows the customer lost. Never restore over the live database blindly.
5. Files: `tar -xf files.tar` and upload the needed ones back to the `documents` bucket.

Practise a restore once before the first customer, and then every few months.
