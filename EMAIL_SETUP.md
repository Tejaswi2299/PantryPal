# PantryPal Domain Email Setup

Target website:

```text
https://pantrypal.dpdns.org
```

Possible branded email address:

```text
hello@pantrypal.dpdns.org
```

Because the domain is a DigitalPlat subdomain, the address uses the full delegated domain
`pantrypal.dpdns.org`.

## Important limitation

DigitalPlat currently only shows nameserver fields. It does not show normal DNS record controls
for TXT, MX, CNAME, SPF, or DKIM records.

That means DigitalPlat alone cannot create a mailbox or verify email sending.

To use real domain email, one of these must be true:

1. You control DNS for `pantrypal.dpdns.org` in Vercel.
2. You move the nameservers from Vercel to a DNS provider that lets you create DNS records.
3. You use the old Vercel account that currently owns the domain and add DNS records there.

## Recommended free path

Use these services:

```text
Vercel: website hosting
Zoho Mail Free: actual mailbox for hello@pantrypal.dpdns.org
Brevo Free: transactional SMTP for Supabase password reset emails
```

Zoho is for receiving and reading email in a mailbox.
Brevo is for automated app emails, like password reset messages.

## Step 1: get DNS record control

Right now, DigitalPlat points the domain to:

```text
ns1.vercel-dns.com
ns2.vercel-dns.com
```

If Vercel says the domain belongs to another account, you cannot manage DNS there.

Best fix:

```text
Log in to the old Vercel account and remove pantrypal.dpdns.org,
or deploy PantryPal from that old Vercel account.
```

Alternative:

```text
Change DigitalPlat nameservers to a DNS host that lets you create MX and TXT records.
```

## Step 2: create a free Zoho mailbox

1. Go to Zoho Mail.
2. Choose the free custom-domain email plan if it is available in your region.
3. Add this domain:

```text
pantrypal.dpdns.org
```

4. Create a user/mailbox:

```text
hello@pantrypal.dpdns.org
```

5. Zoho will give DNS records for ownership verification and mail delivery.

You will need to add records like:

```text
TXT verification record
MX records
SPF TXT record
DKIM TXT record
```

Add those records wherever DNS is actually controlled.

## Step 3: configure Brevo for password reset emails

1. Create a Brevo account.
2. Verify the sender email or domain.
3. Get SMTP credentials from Brevo.
4. Configure Supabase SMTP with:

```text
Host: smtp-relay.brevo.com
Port: 587
Username: Brevo SMTP login
Password: Brevo SMTP key
Sender email: hello@pantrypal.dpdns.org
Sender name: PantryPal
```

Local Supabase config already expects:

```text
BREVO_SMTP_USER
BREVO_SMTP_KEY
BREVO_SENDER_EMAIL
```

Do not commit real SMTP secrets to git.

## Step 4: configure Supabase Auth redirects

In hosted Supabase, set:

```text
Site URL: https://pantrypal.dpdns.org
Redirect URLs:
https://pantrypal.dpdns.org
https://pantrypal.dpdns.org/**
```

Password reset emails will then redirect users to the PantryPal reset-password screen.

## If DNS remains blocked

If you cannot add DNS records anywhere, use:

```text
PantryPal website: Vercel free domain
Email sending: Brevo verified personal sender
Mailbox: existing Gmail
```

This is not fully branded, but it lets the app work while the domain ownership issue is solved.
