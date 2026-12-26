/*
  Growth Loop: stage content for the home page "How SmartHive works" section.

  This is the ONLY place the six stages' copy lives. scripts/build-growth-loop.js
  turns it into static HTML (the cards and the detail panels) inside home.html,
  so the content is crawlable and works without JavaScript.

  Edit this file, then run:   npm run build:shared
  npm run check fails if home.html is out of date with this file.

  Fields per stage
    id          url-safe key, used for element ids (do not change once live)
    number      display number, "01" to "06"
    title       card + panel title
    description one short line on the card (keep it under ~45 characters)
    icon        Font Awesome 6 classes for the card icon
    kpi         the metric NAME SmartHive tracks for this stage (no numbers)
    tactics     exactly 3 short bullets for "What we do"
    tools       2 to 4 { label, icon } chips for "Tools"
    bottleneck  one sentence for "Common bottleneck"

  TODO (SmartHive team): confirm kpi, tactics, tools and bottleneck for every
  stage. Titles and descriptions are the current live copy; everything else is
  sample content written for review.
*/
module.exports = {
  stages: [
    {
      id: 'acquire',
      number: '01',
      title: 'Acquire',
      description: 'Get found by the right patients.',
      icon: 'fa-solid fa-magnifying-glass',
      kpi: 'Cost per lead',
      tactics: [
        'Google and Meta ads aimed at high-intent local patients',
        'Local SEO for treatment and location searches',
        'Google Business Profile optimization and reviews'
      ],
      tools: [
        { label: 'Google Ads', icon: 'fa-brands fa-google' },
        { label: 'Meta Ads', icon: 'fa-brands fa-meta' },
        { label: 'Google Business Profile', icon: 'fa-solid fa-location-dot' }
      ],
      bottleneck: 'Ad spend sends traffic to pages that were never built to convert it.'
    },
    {
      id: 'convert',
      number: '02',
      title: 'Convert',
      description: 'Turn attention into inquiry.',
      icon: 'fa-solid fa-arrow-trend-up',
      kpi: 'Inquiry rate',
      tactics: [
        'Treatment landing pages with one clear next step',
        'Short, mobile-first inquiry forms',
        'Offers and proof placed where patients decide'
      ],
      tools: [
        { label: 'Landing pages', icon: 'fa-solid fa-window-maximize' },
        { label: 'Web forms', icon: 'fa-solid fa-list-check' },
        { label: 'Call tracking', icon: 'fa-solid fa-phone' }
      ],
      bottleneck: 'Visitors leave because the next step is unclear or the form is too long.'
    },
    {
      id: 'book',
      number: '03',
      title: 'Book',
      description: 'Turn inquiries into appointments.',
      icon: 'fa-solid fa-calendar-check',
      kpi: 'Show-up rate',
      tactics: [
        'Instant lead follow-up by text and email',
        'Online booking linked to your calendar',
        'Automated reminders that reduce no-shows'
      ],
      tools: [
        { label: 'CRM automation', icon: 'fa-solid fa-diagram-project' },
        { label: 'Online booking', icon: 'fa-solid fa-calendar-days' },
        { label: 'SMS reminders', icon: 'fa-solid fa-comment-sms' }
      ],
      bottleneck: 'Leads are not followed up within 5 minutes.'
    },
    {
      id: 'treat',
      number: '04',
      title: 'Treat',
      description: 'Deliver a better patient experience.',
      icon: 'fa-solid fa-stethoscope',
      kpi: 'Patient satisfaction',
      tactics: [
        'Pre-visit messages that set expectations',
        'Post-treatment check-ins and care instructions',
        'Feedback requests after every visit'
      ],
      tools: [
        { label: 'Patient surveys', icon: 'fa-solid fa-clipboard-check' },
        { label: 'Review requests', icon: 'fa-solid fa-star' },
        { label: 'Email', icon: 'fa-solid fa-envelope' }
      ],
      bottleneck: 'Great treatments, but no system for capturing feedback and reviews.'
    },
    {
      id: 'retain',
      number: '05',
      title: 'Retain',
      description: 'Turn appointments into relationships.',
      icon: 'fa-solid fa-gem',
      kpi: 'Repeat visits',
      tactics: [
        'Rebooking prompts timed to each treatment cycle',
        'Membership programs that reward loyalty',
        'Personal follow-ups between visits'
      ],
      tools: [
        { label: 'Memberships', icon: 'fa-solid fa-id-card' },
        { label: 'Email', icon: 'fa-solid fa-envelope' },
        { label: 'SMS', icon: 'fa-solid fa-comment-sms' }
      ],
      bottleneck: 'Patients are not rebooked before they leave the clinic.'
    },
    {
      id: 'reactivate',
      number: '06',
      title: 'Reactivate',
      description: 'Reconnect lost momentum.',
      icon: 'fa-solid fa-rotate-left',
      kpi: 'Win-back rate',
      tactics: [
        'Segmenting lapsed patients by last treatment',
        'Win-back campaigns with a reason to return',
        'Routing re-engaged patients back into booking'
      ],
      tools: [
        { label: 'Patient database', icon: 'fa-solid fa-database' },
        { label: 'Win-back campaigns', icon: 'fa-solid fa-bullhorn' },
        { label: 'SMS', icon: 'fa-solid fa-comment-sms' }
      ],
      bottleneck: 'Past patients are never contacted again after their last visit.'
    }
  ]
};
