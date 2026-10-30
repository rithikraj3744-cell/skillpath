# Fix: Email codes are not configured yet

The message means at least one server setting is missing, or RECOVERY_SECRET is shorter than 32 characters. Firebase Email/Password alone does not configure this application's custom six-digit email sender.

1. Create or open your Resend account. Add a domain you control in Domains and add the displayed DNS records at your DNS provider. Wait for verification. You cannot verify an institution-owned domain unless its administrator gives you DNS access.
2. Create a Resend API key authorized to send email.
3. In Vercel, open the SkillPath project, then Settings > Environment Variables. Add these to Production (and Preview if testing a preview deployment):

| Name | Value |
| --- | --- |
| RESEND_API_KEY | Your actual Resend API key |
| RECOVERY_FROM_EMAIL | SkillPath <noreply@YOUR_VERIFIED_DOMAIN> |
| RECOVERY_SECRET | A private randomly generated value of at least 32 characters |

Generate a secret locally with Node.js: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Keep it private. Do not use the example text as the actual value or paste secrets in chat. Preserve an existing valid recovery secret if already configured.

4. Redeploy the Vercel project so the new environment values are used.
5. Refresh the website, click Send verification code, and check the recipient's inbox and spam folder.

The sender domain is yours; the recipient may be any valid student email address. Resend's default test sender is restricted and is not suitable for arbitrary student recipients. For a restricted testing account, follow Resend's permitted-recipient rules.

Once these three settings are present, the button is enabled. That check does not validate the credentials or deliverability: a rejected sender, invalid API key, exhausted quota, or Firebase service-account permissions can still cause a send/verification error. Use a real test inbox to validate the full flow after deployment.

If you do not own a sender domain, configure one or choose a different supported mail delivery approach before inviting students. Do not remove the server verification check or manually mark arbitrary accounts verified to bypass setup.
