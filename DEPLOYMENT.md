# PantryPal Website Deployment

Production domain:

```text
https://pantrypal.dpdns.org
```

## 1. Deploy the frontend on Vercel

Create a Vercel project from this repository and set the project root directory to:

```text
web
```

Vercel should use:

```text
Build command: npm run build
Output directory: dist
Install command: npm install
```

The Vercel config lives at:

```text
web/vercel.json
```

## 2. Add Vercel environment variables

In Vercel project settings, add:

```text
VITE_SUPABASE_URL=<your hosted Supabase project URL>
VITE_SUPABASE_PUBLISHABLE_KEY=<your hosted Supabase publishable or anon key>
```

Do not use the local `127.0.0.1` Supabase values in production.

## 3. Add the custom domain in Vercel

In Vercel, add:

```text
pantrypal.dpdns.org
```

Vercel will show the exact DNS record it expects. For a subdomain, it is typically a CNAME:

```text
Type: CNAME
Name: pantrypal
Value: cname.vercel-dns.com
```

If Vercel shows a different target, use the target Vercel gives you.

## 4. Configure DNS at the domain provider

In the DNS manager for `dpdns.org`, create or update the record:

```text
Type: CNAME
Host/Name: pantrypal
Target/Value: cname.vercel-dns.com
```

Wait for DNS propagation, then verify the domain in Vercel.

## 5. Configure Supabase Auth URLs

In the hosted Supabase dashboard, go to Authentication URL configuration.

Set:

```text
Site URL: https://pantrypal.dpdns.org
```

Add redirect URLs:

```text
https://pantrypal.dpdns.org
https://pantrypal.dpdns.org/**
```

This is required so password reset links return users to the deployed PantryPal site.

## 6. Configure real password reset email

Use Brevo SMTP in the hosted Supabase dashboard.

```text
Host: smtp-relay.brevo.com
Port: 587
Username: <your Brevo SMTP login>
Password: <your Brevo SMTP key>
Sender email: <your verified sender email>
Sender name: PantryPal
```

Use the email template in:

```text
supabase/templates/recovery.html
```

The template only includes the reset button, not the one-time code.
