// Ready-to-use template packs. Each installs as a folder of snippets.
// Written in UK English. Shortcuts use a prefix per pack so packs can be installed side by side.

export const GALLERY_CATEGORIES = ['Support', 'Sales', 'Healthcare', 'Education', 'Recruiting', 'Marketing', 'Property', 'Technology', 'Productivity'];

export const GALLERY = [
  {
    id: 'support-issue-resolution',
    category: 'Support',
    featured: true,
    name: 'Issue resolution messages',
    description: 'Acknowledge, update and close customer issues with consistent, personal replies. Includes refunds, escalations and a satisfaction check.',
    snippets: [
      { name: 'Acknowledge a new issue', shortcut: '/ack', content: 'Hi {formtext: name=customer; default=there},\n\nThank you for contacting us about {formtext: name=issue; default=your order}. I am sorry for the trouble this has caused.\n\nI have logged this as reference {formtext: name=ref; default=CS-1001} and I will update you by {formdate: dddd D MMMM; name=by; default={time: YYYY-MM-DD; shift=+1D(skip=SAT, SUN)}}.\n\nKind regards,\n{user: name}' },
      { name: 'Progress update', shortcut: '/upd', content: 'Hi {formtext: name=customer; default=there},\n\nA quick update on {formtext: name=ref; default=your case}: {formmenu: we are still investigating; our engineers have found the cause; a fix is being tested; name=status}.\n\n{formtoggle: name=Need more information; default=no}To help us move faster, could you send {formparagraph: name=info; rows=2; default=a screenshot of the error}?\n\n{endformtoggle}I will be in touch again {formmenu: tomorrow; within 2 working days; by the end of the week; name=next}.\n\nKind regards,\n{user: name}' },
      { name: 'Issue resolved', shortcut: '/resolved', content: 'Hi {formtext: name=customer; default=there},\n\nGood news: {formtext: name=ref; default=your case} is now resolved. {formparagraph: name=fix; rows=2; default=We have corrected the setting that caused the problem.}\n\nIf anything is still not right, simply reply to this email and it will come straight back to me.\n\n{import: /csat}\n\nKind regards,\n{user: name}' },
      { name: 'Refund confirmation', shortcut: '/refund', content: 'Hi {formtext: name=customer; default=there},\n\nI have processed a refund of {=amount; format=$,.2f} for order {formtext: name=order; default=12345}. You should see it within {formmenu: 3 to 5; 5 to 10; name=days} working days.\n\nRefund amount: {formtext: name=amount; default=25; cols=8}\n{if: amount > 100}{note: preview=yes; color=red}Refunds over £100 need team lead approval before sending.{endnote}{endif}\nKind regards,\n{user: name}' },
      { name: 'Escalation to second line', shortcut: '/escalate', content: 'Escalation: {formtext: name=ref; default=CS-1001}\nCustomer: {formtext: name=customer}\nPriority: {formmenu: P1 critical; P2 high; P3 normal; name=priority}\nSummary: {formparagraph: name=summary; rows=3}\nSteps tried: {formparagraph: name=steps; rows=3}\nRaised by {user: name} on {time: D MMM YYYY [at] HH:mm}\n{if: priority = "P1 critical"}{error: P1 escalations must also be phoned through to the duty manager; type=warning}{endif}' },
      { name: 'Satisfaction check', shortcut: '/csat', content: 'How did we do? Reply with a score from 1 to 5 and any comments. It only takes a moment and helps us improve.' },
    ],
  },
  {
    id: 'sales-sdr-cold-emails',
    category: 'Sales',
    featured: true,
    name: 'SDR cold emails',
    description: 'Short, personal outreach emails with a follow-up sequence. Pulls the prospect name into each line.',
    snippets: [
      { name: 'First touch', shortcut: '/cold1', content: 'Hi {formtext: name=first; default=Alex},\n\nI noticed {formtext: name=company; default=your team} is {formmenu: growing quickly; hiring for IT roles; opening a new site; name=trigger}. When that happens, {formparagraph: name=pain; rows=2; default=IT support often struggles to keep up}.\n\nWe help companies like {=company} {formtext: name=value; default=keep everyone working without the downtime}. Would a 15 minute call {formmenu: this week; next week; name=when} be useful?\n\nBest,\n{user: name}' },
      { name: 'Follow-up 1', shortcut: '/cold2', content: 'Hi {formtext: name=first; default=Alex},\n\nFollowing up on my note from {formmenu: last week; a few days ago; name=ago}. I thought this might be relevant: {formparagraph: name=proof; rows=2; default=we recently cut ticket wait times by 40% for a similar business}.\n\nWorth a quick chat?\n\n{user: name}' },
      { name: 'Break-up email', shortcut: '/cold3', content: 'Hi {formtext: name=first; default=Alex},\n\nI have not heard back, so I will assume the timing is not right and close my notes for now. If things change, just reply to this email.\n\nAll the best,\n{user: name}' },
      { name: 'Meeting confirmation', shortcut: '/meet', content: 'Hi {formtext: name=first; default=Alex},\n\nThanks for making the time. Confirming we are speaking on {formdate: dddd D MMMM [at] HH:mm; name=when}.\n\nAgenda:\n{repeat: for item in split(agenda, ",")}→ {=trim(item)}\n{endrepeat}\n{note}Agenda items: {formtext: name=agenda; default=Your current setup, Pain points, Next steps; cols=40}{endnote}Speak soon,\n{user: name}' },
      { name: 'Quote with discount', shortcut: '/quote', content: 'Monthly price per user: {formtext: name=price; default=45; cols=6}\nUsers: {formtext: name=users; default=20; cols=6}\nDiscount: {formmenu: 0; 5; 10; 15; name=discount; itemformatter=(d) -> d & "%"}\n\nYour monthly total is {=price * users * (1 - discount / 100); format=$,.2f} excluding VAT, which is {=price * users * (1 - discount / 100) * 12; format=$,.0f} a year.\n{if: discount >= 15}{note: color=red}15% needs director sign-off.{endnote}{endif}' },
    ],
  },
  {
    id: 'healthcare-soap',
    category: 'Healthcare',
    featured: true,
    name: 'SOAP notes',
    description: 'Structured clinical notes with vital signs, BMI calculation and plan follow-up dates.',
    snippets: [
      { name: 'SOAP note', shortcut: '/soap', content: 'SOAP NOTE: {time: D MMM YYYY HH:mm}\nClinician: {user: name}\n\nS (Subjective)\nPresenting complaint: {formtext: name=complaint; cols=40}\nHistory: {formparagraph: name=history; rows=3}\nPain score: {formmenu: 0; 1; 2; 3; 4; 5; 6; 7; 8; 9; 10; name=pain}/10\n\nO (Objective)\nBP: {formtext: name=bp; default=120/80; cols=8} mmHg  HR: {formtext: name=hr; default=72; cols=4} bpm  Temp: {formtext: name=temp; default=36.8; cols=4} °C\nWeight: {formtext: name=kg; default=70; cols=4} kg  Height: {formtext: name=cm; default=170; cols=4} cm  BMI: {=kg / (cm / 100)^2; format=.1f}\nExamination: {formparagraph: name=exam; rows=3}\n\nA (Assessment)\n{formparagraph: name=assessment; rows=2}\n\nP (Plan)\n{formparagraph: name=plan; rows=3}\nReview: {formdate: D MMM YYYY; name=review; default={time: YYYY-MM-DD; shift=+14D}}\n{if: temp > 38}{note: color=red}Temperature above 38 °C: consider sepsis screening.{endnote}{endif}' },
      { name: 'Vital signs', shortcut: '/vitals', content: 'BP {formtext: name=bp; default=120/80; cols=8} mmHg, HR {formtext: name=hr; default=72; cols=4} bpm, RR {formtext: name=rr; default=16; cols=4}, SpO2 {formtext: name=spo2; default=98; cols=4}%, Temp {formtext: name=temp; default=36.8; cols=4} °C{if: spo2 < 94}{error: SpO2 below 94%: check and escalate; type=warning}{endif}' },
      { name: 'Medication instructions', shortcut: '/med', content: '{formtext: name=drug; default=Amoxicillin} {formtext: name=dose; default=500mg; cols=8}, {formmenu: once; twice; three times; four times; name=freq} a day for {formtext: name=days; default=7; cols=4} days. {formtoggle: name=With food; default=yes}Take with food. {endformtoggle}Finish the full course.' },
      { name: 'Discharge summary', shortcut: '/discharge', content: 'Discharge summary\nDate: {time: D MMMM YYYY}\nDiagnosis: {formtext: name=dx; cols=40}\nTreatment given: {formparagraph: name=tx; rows=3}\nFollow-up: {formmenu: GP in 1 week; clinic in 2 weeks; none required; name=fu}\nAdvice: return if symptoms worsen, you develop a high temperature, or you are worried.' },
    ],
  },
  {
    id: 'education-report-cards',
    category: 'Education',
    featured: true,
    name: 'Report card generator',
    description: 'Build balanced report comments from a few choices. Pronouns, grades and targets update together.',
    snippets: [
      { name: 'Report comment', shortcut: '/report', content: '{pr=["she": ["she", "her", "her"], "he": ["he", "him", "his"], "they": ["they", "them", "their"]][pronoun]}{formtext: name=student; default=Sam} has {formmenu: worked very hard; made steady progress; found this term challenging; name=effort} in {formtext: name=subject; default=Maths} this term. {=proper(pr[1])} {formmenu: shows real confidence with; is developing in; needs more support with; name=level} {formtext: name=topic; default=fractions and decimals}.\n\nCurrent grade: {formmenu: A; B; C; D; E; name=grade}.{if: grade = "A" or grade = "B"} An excellent result.{endif}\n\nNext step: {=pr[3]} target is to {formtext: name=target; default=show working in every answer; cols=40}.{note}\nPronouns: {formmenu: she; he; they; name=pronoun}{endnote}' },
      { name: 'Parent email', shortcut: '/parent', content: 'Dear {formtext: name=parent; default=Parent or carer},\n\nI am writing about {formtext: name=student; default=Sam}. {formmenu: I wanted to share some good news; I would like to arrange a chat; name=reason}: {formparagraph: name=detail; rows=3}\n\n{formtoggle: name=Offer meeting; default=yes}Would you be free on {formdate: dddd D MMMM; name=date; default={time: YYYY-MM-DD; shift=+2D(skip=SAT, SUN)}}?\n\n{endformtoggle}Kind regards,\n{user: name}' },
      { name: 'Assignment feedback', shortcut: '/fb', content: 'Score: {formtext: name=score; default=34; cols=4} out of {formtext: name=total; default=40; cols=4} ({=score / total; format=.0%})\nStrength: {formtext: name=www; default=clear structure; cols=40}\nEven better if: {formtext: name=ebi; default=more evidence in paragraph two; cols=40}\n{if: score / total >= 0.85}Outstanding work.{elseif: score / total >= 0.6}Good work.{else}Let us go through this together.{endif}' },
      { name: 'Late work reminder', shortcut: '/late', content: 'Hi {formtext: name=student; default=Sam}, a reminder that your {formtext: name=work; default=essay} was due on {formdate: dddd D MMMM; name=due; default={time: YYYY-MM-DD; shift=-2D}}. Please hand it in by {time: dddd D MMMM; shift=+2D(skip=SAT, SUN)}.' },
    ],
  },
  {
    id: 'recruiting',
    category: 'Recruiting',
    name: 'Recruiter outreach and scheduling',
    description: 'Candidate outreach, interview invitations, rejections and offers.',
    snippets: [
      { name: 'Candidate outreach', shortcut: '/rout', content: 'Hi {formtext: name=first; default=Jordan},\n\nI came across your profile and your experience with {formtext: name=skill; default=Microsoft 365 administration} stood out. We are hiring a {formtext: name=role; default=Senior Service Desk Engineer} at {formtext: name=company; default=Arc}, {formmenu: fully remote; hybrid; office based; name=mode}.\n\nWould you be open to a short call?\n\nBest,\n{user: name}' },
      { name: 'Interview invitation', shortcut: '/rint', content: 'Hi {formtext: name=first; default=Jordan},\n\nThank you for applying for the {formtext: name=role; default=role}. We would like to invite you to a {formmenu: video; phone; in-person; name=type} interview on {formdate: dddd D MMMM [at] HH:mm; name=when}.\n\n{if: type = "in-person"}Our address is Unit 9 Carnival Business Park, Basildon, Essex, SS14 3WN.{else}I will send a calendar invite with joining details.{endif}\n\nPlease reply to confirm.\n\n{user: name}' },
      { name: 'Polite rejection', shortcut: '/rrej', content: 'Hi {formtext: name=first; default=Jordan},\n\nThank you for your time and interest in the {formtext: name=role; default=role}. After careful thought we have decided to move forward with other candidates{formtoggle: name=Keep on file; default=yes}, but we would love to keep your details on file for future roles{endformtoggle}.\n\nI wish you every success.\n\n{user: name}' },
      { name: 'Offer summary', shortcut: '/roffer', content: 'Role: {formtext: name=role; default=Engineer}\nSalary: {formtext: name=salary; default=42000; cols=8} ({=salary / 12; format=$,.0f} a month)\nStart date: {formdate: D MMMM YYYY; name=start; default={time: YYYY-MM-DD; shift=+1M}}\nHoliday: {formmenu: 25; 28; name=leave} days plus bank holidays' },
    ],
  },
  {
    id: 'marketing',
    category: 'Marketing',
    name: 'Marketing and social',
    description: 'Social posts, campaign briefs and UTM links built from a few fields.',
    snippets: [
      { name: 'UTM link builder', shortcut: '/utm', content: '{formtext: name=url; default=https://www.arcsystems.co.uk; cols=40}?utm_source={=urlencode(lower(source))}&utm_medium={=urlencode(medium)}&utm_campaign={=urlencode(replace(lower(campaign), " ", "-"))}\n{note}Source: {formmenu: LinkedIn; Newsletter; Google; name=source} Medium: {formmenu: social; email; cpc; name=medium} Campaign: {formtext: name=campaign; default=Winter offer}{endnote}' },
      { name: 'Campaign brief', shortcut: '/brief', content: 'Campaign: {formtext: name=campaign; cols=40}\nGoal: {formmenu: Awareness; Leads; Retention; name=goal}\nAudience: {formtext: name=audience; cols=40}\nKey message: {formparagraph: name=message; rows=2}\nChannels: {formmenu: LinkedIn; Email; Web; Events; multiple=yes; default=LinkedIn; name=channels; formatter=(c) -> join(c, "ARC_AND")}\nLaunch: {formdate: D MMMM YYYY; name=launch}\nBudget: {formtext: name=budget; default=5000; cols=8} ({=budget / count(channels); format=$,.0f} per channel)' },
      { name: 'Event post', shortcut: '/event', content: 'Join us on {formdate: dddd D MMMM; name=date} for {formtext: name=event; default=our IT security briefing}. {formparagraph: name=detail; rows=2; default=Practical steps to protect your business, with time for questions.}\n\nBook your place: {formtext: name=link; default=https://www.arcsystems.co.uk; cols=40}' },
    ],
  },
  {
    id: 'property',
    category: 'Property',
    name: 'Property managers',
    description: 'Tenant communication: maintenance, rent reminders, inspections and move-in.',
    snippets: [
      { name: 'Maintenance scheduled', shortcut: '/maint', content: 'Dear {formtext: name=tenant; default=Tenant},\n\nWe have booked {formtext: name=trade; default=a plumber} to {formtext: name=job; default=repair the leaking tap} at {formtext: name=address; cols=40} on {formdate: dddd D MMMM; name=date}, between {formmenu: 8am and 12pm; 12pm and 5pm; name=slot}.\n\n{formtoggle: name=Access needed; default=yes}Please make sure someone is home, or let us know if we may use the managed key.\n\n{endformtoggle}Kind regards,\n{user: name}' },
      { name: 'Rent reminder', shortcut: '/rent', content: 'Dear {formtext: name=tenant; default=Tenant},\n\nThis is a friendly reminder that rent of {formtext: name=rent; default=950; cols=6} is due on {formdate: D MMMM; name=due; default={time: YYYY-MM-DD; shift=>M}}.{if: overdue} Our records show {=overdue; format=$,.2f} is currently overdue.{endif}\n\nOverdue amount: {formtext: name=overdue; default=0; cols=6}\n\nKind regards,\n{user: name}' },
      { name: 'Inspection notice', shortcut: '/inspect', content: 'Dear {formtext: name=tenant; default=Tenant},\n\nWe will carry out a routine inspection on {formdate: dddd D MMMM; name=date; default={time: YYYY-MM-DD; shift=+14D}}. We give at least 24 hours notice as required. The visit takes about 20 minutes.\n\nKind regards,\n{user: name}' },
    ],
  },
  {
    id: 'technology-it-support',
    category: 'Technology',
    featured: true,
    name: 'IT service desk',
    description: 'Ticket replies, password resets, onboarding checklists and change notices for managed service teams.',
    snippets: [
      { name: 'Ticket received', shortcut: '/tkt', content: 'Hi {formtext: name=user; default=there},\n\nThanks for raising ticket {formtext: name=ticket; default=INC0001}. We have set the priority to {formmenu: P1 (response within 1 hour); P2 (response within 4 hours); P3 (response within 1 working day); P4 (response within 3 working days); name=priority}.\n\n{formtoggle: name=Remote session; default=no}So we can take a look, please join a remote session using the link we will send shortly.\n\n{endformtoggle}Kind regards,\n{user: name}\nArc service desk · 01268 288100' },
      { name: 'Password reset done', shortcut: '/pwreset', content: 'Hi {formtext: name=user; default=there},\n\nYour password has been reset. Your temporary password is: {random-password: length=14}\n\nYou will be asked to choose a new one when you next sign in. Never share your password, and we will never ask you for it.\n\n{user: name}' },
      { name: 'New starter checklist', shortcut: '/starter', content: 'New starter: {formtext: name=starter; cols=30}\nStart date: {formdate: dddd D MMMM YYYY; name=start}\nRole: {formtext: name=role; cols=30}\n\n{repeat: for task in ["Create Microsoft 365 account", "Assign licence", "Add to security groups", "Enrol laptop in Intune", "Set up MFA", "Add to phone system"]}☐ {=task}\n{endrepeat}{formtoggle: name=Needs VPN; default=no}☐ Issue VPN profile\n{endformtoggle}{formtoggle: name=Line manager admin; default=no}☐ Grant manager approval rights\n{endformtoggle}' },
      { name: 'Planned maintenance notice', shortcut: '/change', content: 'Planned maintenance: {formtext: name=system; default=email service}\nWhen: {formdate: dddd D MMMM [from] HH:mm; name=start; default={time: YYYY-MM-DD 18:00; shift=>FRI}} for about {formmenu: 30 minutes; 1 hour; 2 hours; name=length}\nImpact: {formparagraph: name=impact; rows=2; default=You may be unable to send or receive email.}\nReference: {formtext: name=ref; default=CHG0001}\n\nNo action is needed. If you have questions, reply to this email or call 01268 288100.' },
      { name: 'Ticket closure', shortcut: '/close', content: 'Hi {formtext: name=user; default=there},\n\nWe are closing ticket {formtext: name=ticket; default=INC0001} as {formmenu: resolved; no response received after three attempts; duplicate of another ticket; name=reason}.\n{if: reason = "resolved"}\nResolution: {formparagraph: name=resolution; rows=2}\n{endif}\nIf the problem comes back, reply within 7 days and we will reopen it.\n\n{user: name}' },
      { name: 'Time on ticket', shortcut: '/time', content: 'Time spent: {formtext: name=mins; default=30; cols=4} minutes ({=mins / 60; format=.2f} hours, billable at {=ceil(mins / 15) * 15} minutes)' },
    ],
  },
  {
    id: 'productivity',
    category: 'Productivity',
    name: 'Everyday productivity',
    description: 'Dates, signatures, meeting notes and quick replies anyone can use.',
    snippets: [
      { name: 'Meeting notes', shortcut: '/notes', content: 'Meeting: {formtext: name=topic; cols=40}\nDate: {time: dddd D MMMM YYYY}\nAttendees: {formtext: name=who; cols=40}\n\nNotes\n{cursor}\n\nActions\n{repeat: actions}☐ \n{endrepeat}\n{note}Number of action lines: {formtext: name=actions; default=3; cols=3}{endnote}' },
      { name: 'Out of office', shortcut: '/ooo', content: 'Thank you for your email. I am out of the office until {formdate: dddd D MMMM; name=back; default={time: YYYY-MM-DD; shift=+7D}} with {formmenu: limited; no; name=access} access to email. For anything urgent, please contact {formtext: name=cover; default=the service desk on 01268 288100}.' },
      { name: 'Next working day', shortcut: '/nwd', content: '{time: dddd D MMMM; shift=+1D(skip=SAT, SUN)}' },
      { name: 'Clipboard to bullet list', shortcut: '/bullets', content: '{repeat: for line in filter(split({clipboard}, "\\n"), (l) -> trim(l) <> "")}→ {=trim(line)}\n{endrepeat}' },
      { name: 'Shrug', shortcut: ':shrug', content: '¯\\\\_(ツ)_/¯' },
    ],
  },
];
