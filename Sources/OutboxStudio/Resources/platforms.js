/* Sending-platform presets.
 *
 * These are technical constraints, not themes — what the platform you send
 * through does to your HTML once it has it. Picking one sets the canvas to
 * that platform's content width and teaches "Check before sending" the limits
 * that would otherwise bite after you hit send.
 *
 * `confidence` is deliberate and is shown to the person:
 *   "high"     — the vendor documents it
 *   "medium"   — documented, but the key number is reported rather than stated
 *   "low"      — the vendor publishes very little; treat as a starting point
 *   "observed" — what users have seen in practice, not vendor documentation
 *
 * Sources are in the comment on each entry so the next person can re-check
 * them; these pages move.
 */
window.EB_PLATFORMS = [
  {
    id: "generic",
    label: "Generic / other",
    contentWidth: 600,
    warnBytes: 102400,
    hardBytes: 0,
    note: "Safe defaults: 600px wide, all styling inline, under 102KB. Works almost anywhere. Pick the platform you actually send through for tighter guidance.",
    confidence: "default"
  },
  {
    // mailchimp.com/help/limitations-of-html-email/
    // mailchimp.com/help/paste-in-html-to-create-an-email/
    id: "mailchimp",
    label: "Mailchimp",
    contentWidth: 600,
    warnBytes: 102400,
    hardBytes: 0,
    requiresHostedImages: true,
    note: "600px content. Every picture must already be on a public web address — Mailchimp will not upload them for you when you paste code in. Over 102KB, Gmail hides the end of your email.",
    confidence: "high"
  },
  {
    // developer.constantcontact.com/api_guide/design_code_emails.html
    // knowledgebase.constantcontact.com/.../33242-Errors-in-a-custom-code-email
    id: "constant-contact",
    label: "Constant Contact",
    contentWidth: 600,
    warnBytes: 102400,
    hardBytes: 409600,
    forbidden: ["[#", "${", "<@"],
    note: "600px content. Hard 400KB limit — over that it will not send at all. Constant Contact makes your styling inline for you and adds its own address footer. Its error checker can rewrite or delete code with no undo.",
    confidence: "high"
  },
  {
    // help.klaviyo.com/hc/en-us/articles/115001435352
    // help.klaviyo.com/hc/en-us/articles/115005254068 (import)
    id: "klaviyo",
    label: "Klaviyo",
    contentWidth: 600,
    warnBytes: 102400,
    hardBytes: 0,
    note: "600px content. Klaviyo re-hosts your pictures on its own servers when you import, and rejects merge tags from other platforms. Needs an unsubscribe tag in a link.",
    confidence: "medium"
  },
  {
    // knowledge.hubspot.com/marketing-email/review-and-decrease-the-size-of-marketing-emails
    // developers.hubspot.com/docs/cms/.../email-template-markup
    id: "hubspot",
    label: "HubSpot",
    contentWidth: 600,
    warnBytes: 102400,
    hardBytes: 0,
    note: "600px content. HubSpot shows its own size estimate against the same 102KB line Gmail uses. It needs unsubscribe and company-address tokens before it will send.",
    confidence: "medium"
  },
  {
    // help.brevo.com/hc/en-us/articles/4672127581074
    id: "brevo",
    label: "Brevo (Sendinblue)",
    contentWidth: 600,
    warnBytes: 102400,
    hardBytes: 1048576,
    note: "600px content. The HTML has to stay under 1MB or it will not send. Brevo publishes very little about what it rewrites, so send yourself a test first.",
    confidence: "low"
  },
  {
    id: "ccb",
    label: "Church or school mail system",
    contentWidth: 570,
    frameWidth: 600,
    warnBytes: 102400,
    hardBytes: 0,
    stripsLinkTag: true,
    note: "Some church and school mail systems put your email inside a fixed 600px frame with a 15px border, so 570px fits exactly. They also tend to drop <link> tags and put a space inside empty table cells. This one comes from what people have seen in practice, not from vendor documentation.",
    confidence: "observed"
  }
];
