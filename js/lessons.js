// Static educational copy. Examples are fictional and never read or write account data.
const sources={
 "gtd": [
  "David Allen Company · Five steps",
  "https://gettingthingsdone.com/what-is-gtd/"
 ],
 "ivy": [
  "James Clear · Ivy Lee retelling",
  "https://jamesclear.com/ivy-lee"
 ],
 "wait": [
  "GTD · Waiting For (PDF, p. 9)",
  "https://gettingthingsdone.com/wp-content/uploads/2018/08/GTD_Outlook_2013-2016_sample.pdf#page=9"
 ],
 "week": [
  "GTD · Weekly Review checklist (PDF)",
  "https://gettingthingsdone.com/wp-content/uploads/2014/10/Weekly_Review_Checklist.pdf"
 ],
 "plan": [
  "GTD · Natural Planning Model",
  "https://gettingthingsdone.com/2024/11/the-natural-planning-model/"
 ],
 "hz": [
  "GTD · Horizons of Focus",
  "https://gettingthingsdone.com/2023/01/choosing-what-to-do/"
 ],
 "rocks": [
  "FranklinCovey · Habit 3",
  "https://www.franklincovey.com/courses/the-7-habits/habit-3/"
 ],
 "pres": [
  "Eisenhower · 1954 address",
  "https://www.presidency.ucsb.edu/documents/address-the-second-assembly-the-world-council-churches-evanston-illinois"
 ],
 "urgent": [
  "Zhu et al. · The Mere Urgency Effect",
  "https://doi.org/10.1093/jcr/ucy008"
 ],
 "reminder": [
  "Gilbert · External reminders",
  "https://pubmed.ncbi.nlm.nih.gov/25404057/"
 ],
 "linked": [
  "Luhmann archive · Linked notes (German)",
  "https://niklas-luhmann-archiv.de/bestand/zettelkasten/tutorial"
 ],
 "birth": [
  "David Allen · The birthday example",
  "https://gettingthingsdone.com/2015/05/podcast-03-david-allen-guides-you-through-a-mind-sweep/"
 ],
 "outcome": [
  "David Allen · Make It Up and Make It Happen (PDF)",
  "https://gettingthingsdone.com/wp-content/uploads/2014/10/MakeItUp.pdf"
 ],
 "box": [
  "Agile Alliance · What is a timebox?",
  "https://agilealliance.org/glossary/timebox/"
 ],
 "marc": [
  "Marc Zao-Sanders · Timeboxing on HBR",
  "https://hbr.org/podcast/2025/03/stop-multitasking-and-try-timeboxing"
 ]
};
const pages={
 "six": {
  "id": "six",
  "icon": "6️⃣",
  "name": "Six",
  "value": "Control",
  "kind": "The Ivy Lee method",
  "title": "The $25,000 to-do list",
  "why": [
   "<strong>Charles Schwab could have paid nothing.</strong>",
   "In James Clear’s telling, the president of Bethlehem Steel wanted his executives to get more done. Ivy Lee asked for fifteen minutes with each of them. After three months, Schwab could pay whatever he thought the advice was worth.",
   "He sent Lee a check for <strong>$25,000.</strong>"
  ],
  "example": "Before you go home, write down the six most important things you need to do tomorrow. Rank them. In the morning, start with number one. Give it your full attention until it’s done. Then move to number two.",
  "here": "Think of a day you crossed a dozen things off your list and still went home thinking about the one thing you never got to.",
  "cue": "What if you did that one first?",
  "skip": "Tonight, put it first on tomorrow’s list. Add up to five more in order. If you get interrupted, come back to the first unfinished card. Check that yesterday’s leftovers still deserve a spot.",
  "related": "now",
  "sources": "ivy",
  "label": "What did Lee teach them?"
 },
 "inbox": {
  "id": "inbox",
  "icon": "📥",
  "name": "Inbox",
  "value": "Presence",
  "kind": "David Allen · Getting Things Done",
  "title": "Stay in the conversation",
  "why": "Your friend is halfway through a story when you remember something you promised yesterday. You start rehearsing the reminder in your head. What did your friend just say?",
  "example": "Write “Ask Maya about Saturday’s key” and go back to listening.",
  "here": "Pick a time to process your Inbox. If you trust you’ll see the note again, you can let the thought go.",
  "cue": "Already know where it goes?",
  "skip": "File a map in Reference. Put a promise to send it on your action list.",
  "related": "clarify",
  "sources": "gtd reminder",
  "label": "A five-second capture"
 },
 "clarify": {
  "id": "clarify",
  "icon": "📥",
  "name": "Process Inbox",
  "value": "Clarity",
  "kind": "David Allen · Getting Things Done",
  "title": "What did you mean by “signs”?",
  "why": "Each time you reread a vague note you have to reconstruct the decision behind it. Make that decision once.",
  "example": "",
  "here": "Process one item at a time. An empty Inbox means you’ve decided what each item needs. The actual work can still be ahead.",
  "cue": "After you make the request",
  "skip": "Move the reply you need into Waiting For, with a day to check back.",
  "related": "waiting",
  "sources": "gtd",
  "choice": {
   "question": "What did the venue say?",
   "items": [
    [
     "“Send us the dimensions.”",
     "Your next action",
     "Measure the sign holders, then send the sizes to the venue. If those are separate steps, make “Signs fit the holders” a project."
    ],
    [
     "“We’ll send you the dimensions.”",
     "Waiting For",
     "Record who promised the measurements and when to ask again."
    ],
    [
     "“Here’s a map of the sign locations.”",
     "Reference",
     "File the map with the project. Unless you owe someone a copy, you’re done."
    ]
   ],
   "initial": 0
  }
 },
 "projects": {
  "id": "projects",
  "icon": "🗂️",
  "name": "Projects",
  "value": "Direction",
  "kind": "David Allen · Getting Things Done",
  "title": "“Mom’s birthday” has been on your list for two weeks.",
  "why": [
   "You remember it every time you look. So why is it still there?",
   "David Allen uses a birthday to show how much one little reminder can leave undecided. Try it yourself."
  ],
  "example": "",
  "here": "",
  "cue": "What’s been sitting on your list?",
  "skip": "Finish the sentence <strong>“I’ll know it’s done when…”</strong> If it takes more than one step, save that result as a project. Then name the next thing you can do. You can figure out the rest as you go.",
  "related": "project",
  "sources": "birth outcome",
  "choice": {
   "question": "What would make her day?",
   "items": [
    [
     "Hearing my voice first thing in the morning",
     "One action",
     "Call Mom at eight, before she heads out for her walk.",
     "When you hang up, you’ve done what you meant to do. Put the call on your calendar. You can skip creating a project."
    ],
    [
     "Having all of us at the same table",
     "The project",
     "Get the whole family together for Mom’s birthday dinner.<b>Your next action</b>Text your siblings. “Can you all do Saturday at six for Mom’s birthday? I’ll book a table.”",
     "You’ve got two minutes before a meeting. That’s enough time to send the text. By the time you come out, you might have a guest list."
    ]
   ],
   "initial": 1
  }
 },
 "waiting": {
  "id": "waiting",
  "icon": "⏳",
  "name": "Waiting For",
  "value": "Trust",
  "kind": "David Allen · Getting Things Done",
  "title": "When can you stop checking your inbox?",
  "why": "You asked Maya for the room code. She said she’d send it Tuesday. It’s Monday, and you’ve already looked twice.",
  "example": "Maya · Saturday’s room code<br>Expected Tuesday · Follow up Wednesday morning",
  "here": "Keep the reply under Maya’s name. Your follow-up date is a reminder for you. Picking it now gives her time to deliver and you a plan if she forgets.",
  "cue": "Have you actually asked?",
  "skip": "Until you send the request, the next move is yours.",
  "related": "person",
  "sources": "wait reminder",
  "label": "Give the promise a place"
 },
 "weekly": {
  "id": "weekly",
  "icon": "🧭",
  "name": "Weekly Review",
  "value": "Reliability",
  "kind": "David Allen · Getting Things Done",
  "title": "What did you promise someone this week?",
  "why": "Think of the last thirty seconds of a meeting, just as everyone stands up. Someone asks a favor. You say, “Of course.” Who wrote it down?",
  "example": "Last Friday you offered to send Alex a map. This Saturday’s workshop tells you when Alex needs it. One quick message keeps that promise.",
  "here": "Gather loose notes, check your calendars and open commitments, then revisit an idea you might finally have room for. Those are the three passes in David Allen’s Weekly Review.",
  "cue": "Only ten minutes today?",
  "skip": "Scan last week’s calendar for one loose end. Come back for the rest of the review later.",
  "related": "review",
  "sources": "week",
  "label": "Look back, then ahead"
 },
 "buckets": {
  "id": "buckets",
  "icon": "🪣",
  "name": "Day buckets",
  "value": "Balance",
  "kind": "App view · Big Rocks analogy",
  "title": "What keeps getting squeezed out?",
  "why": "In Stephen Covey’s demonstration, the big rocks fit in the jar if you put them in first. The gravel settles around them. Which part of your day keeps getting buried under the small stuff?",
  "example": "You want a first exercise that makes beginners feel capable. Give it 45 minutes before filing receipts. The receipts can still get done after lunch.",
  "here": "Buckets group your Six cards, daily checks and labels. Finish every line or reach the minute goal to fill a bucket. You can work ahead or skip one with “Not today.”",
  "cue": "What does “full” mean?",
  "skip": "You gave the work its share of the day. The card may still be open. For a fixed start and stop, try timeboxing.",
  "related": "timeboxing",
  "sources": "rocks",
  "label": "Give the big rock a turn"
 },
 "matrix": {
  "id": "matrix",
  "icon": "🔲",
  "name": "Matrix",
  "value": "Perspective",
  "kind": "Eisenhower matrix · App adaptation",
  "title": "What matters even if nobody is asking?",
  "why": "A ringing phone tells you how soon to respond. It tells you very little about what’s at stake. Ask the two questions separately.",
  "example": "",
  "here": "The app uses hard due dates within seven days by default, overdue work and late follow-ups for urgency. Flags and active goals suggest importance. A star overrides that guess.",
  "cue": "Try the quietest box",
  "skip": "Look in Schedule. Pick one important task that will be much harder if you wait another week.",
  "related": "timeboxing",
  "sources": "rocks pres urgent",
  "choice": {
   "question": "What would happen if you waited?",
   "items": [
    [
     "The printer would miss today’s run",
     "Do · urgent and important",
     "The proof is flagged and due today. Send it while the printer still has a slot."
    ],
    [
     "Beginners might struggle on Saturday",
     "Schedule · important, no deadline yet",
     "Flag the opening exercise and choose a time to test it. You can protect the quality of the class before anyone complains."
    ],
    [
     "The table count is due and Tess can handle it",
     "Delegate · urgent, lower priority for you",
     "Ask Tess to take it on. Track the answer in Waiting For once she agrees."
    ],
    [
     "Nothing would change",
     "Park · neither",
     "If an idea can wait indefinitely, move it to Someday/Maybe and reconsider it later."
    ]
   ],
   "initial": 1
  }
 },
 "horizons": {
  "id": "horizons",
  "icon": "🏔️",
  "name": "Horizons",
  "value": "Purpose",
  "kind": "David Allen · Getting Things Done",
  "title": "Would you choose this week again?",
  "why": "You crossed off everything on the list. Did the things that got your time deserve it?",
  "example": "You’re testing an exercise for Saturday’s class. The class is part of your community program. The aim is a studio where a first-time visitor feels at home.",
  "here": "Look from actions to projects, ongoing responsibilities, goals, vision and purpose. Now come back down. Which action deserves another hour?",
  "cue": "Choose between two good options",
  "skip": "Would a more polished flyer or a beginner’s first successful print do more for that purpose?",
  "related": "tree",
  "sources": "hz",
  "label": "Follow one action up the levels"
 },
 "tree": {
  "id": "tree",
  "icon": "🌳",
  "name": "Tech Tree",
  "value": "Progress",
  "kind": "App view · Dependencies",
  "title": "Who’s waiting on fifteen minutes of your time?",
  "why": "Saturday’s class needs eighteen kits. A volunteer can collect the workbooks. Another can pack them. Both are waiting on the printer, and the printer is waiting on one file from you.",
  "example": "",
  "here": "Open Tech Tree from Organize or Horizons and trace a destination. The path shows which cards are ready for Six. A link means one job needs another. Dashed suggestions only count once you accept them.",
  "cue": "A quick test before linking",
  "skip": "Could both jobs start right now? If so, they can sit side by side. Use Six for the order you prefer.",
  "related": "six",
  "sources": "",
  "choice": {
   "question": "Which job would you start first?",
   "items": [
    [
     "Send the print proof",
     "The next step opens",
     "Send the proof now and the printer can make all eighteen copies while you pick up name tags.",
     "Once you have both the workbooks and the name tags, you can pack the kits."
    ],
    [
     "Pick up the name tags",
     "One requirement met",
     "You have the name tags. Now you still need to send the proof and wait for the printer.",
     "Both jobs count. Sending the proof first lets the printer work while you run the errand."
    ]
   ],
   "initial": 0
  }
 },
 "now": {
  "id": "now",
  "icon": "▶️",
  "name": "What now?",
  "value": "Momentum",
  "kind": "Getting Things Done · App adaptation",
  "title": "Your meeting starts in fifteen minutes",
  "why": "You could spend the entire gap choosing what to do. First check where you are, how much time you have and what you have the energy for.",
  "example": "Call Tess to confirm the table count. She can arrange the delivery while you’re in your meeting.",
  "here": "The app filters available work and ranks the remaining choices using signals such as deadlines and flags. Check the suggestion against what you know.",
  "cue": "Have a longer stretch?",
  "skip": "If your top pick in Six fits, protect that time for it.",
  "related": "six",
  "sources": "gtd",
  "label": "A phone and ten minutes"
 },
 "daily": {
  "id": "daily",
  "icon": "☀️",
  "name": "Daily review",
  "value": "A realistic day",
  "kind": "App routine · Morning and evening",
  "title": "How many hours did you just promise away?",
  "why": "The calendar says the studio visit lasts one hour. You know the round trip takes another. Check what’s fixed before you decide what else fits.",
  "example": "The opening exercise needs a quiet stretch. Choose it for Six, then use Fit in to reserve time. The receipts can wait until you get back.",
  "here": "Daily review and Six share one list. At shutdown, check what you finished and choose what deserves another day.",
  "cue": "Does the work have a way of expanding?",
  "skip": "Decide where you’ll stop before you start. A timebox can help.",
  "related": "timeboxing",
  "sources": "",
  "label": "Before lunch"
 },
 "plan": {
  "id": "plan",
  "icon": "📝",
  "name": "Plan it",
  "value": "A clear path",
  "kind": "David Allen · Natural Planning Model",
  "title": "Imagine the moment it all works",
  "why": "What would you see, hear or feel if this project went well? A vivid answer can reveal work you’d miss by starting with a blank task list.",
  "example": "The first guest sits down and makes a print without asking for help. Now you can picture the sample print, instructions and tools that need to be at each seat.",
  "here": "Full follows David Allen’s five phases. Ask why, picture success, brainstorm, organize and choose next actions. Quick keeps the outcome, ideas and next actions.",
  "cue": "Test the plan",
  "skip": "If a guest arrived five minutes early, what would you wish you’d done already? Put that action on the project.",
  "related": "project",
  "sources": "plan",
  "label": "Picture the first minute"
 },
 "sweep": {
  "id": "sweep",
  "icon": "🧹",
  "name": "Mind sweep",
  "value": "Headspace",
  "kind": "David Allen · Getting Things Done",
  "title": "Who lent you something recently?",
  "why": "One specific question can bring back a promise that “Am I forgetting anything?” never seems to find. A mind sweep gives you a series of those questions.",
  "example": "The projector is in your trunk. Who needs it next? When did you promise to return it?",
  "here": "Capture whatever comes up, even a few words. Weekly Review includes these prompts. You can sort the answers in Process Inbox.",
  "cue": "Try another prompt",
  "skip": "Whose message did you read when you were too busy to answer?",
  "related": "capture",
  "sources": "week",
  "label": "Follow the memory"
 },
 "someday": {
  "id": "someday",
  "icon": "💭",
  "name": "Someday/Maybe",
  "value": "Freedom",
  "kind": "David Allen · Getting Things Done",
  "title": "You can love an idea and still say “later”",
  "why": "It’s easier to give today’s commitments your attention when a good idea has a place you know you’ll visit again.",
  "example": "Save “Teach a winter printing class.” You can enjoy the idea today without promising anyone a date.",
  "here": "Revisit the list in Weekly Review. If you’re ready, choose a first action. If the idea no longer appeals, let it go.",
  "cue": "Already know when to revisit it?",
  "skip": "Choose Tickler if the answer depends on the winter schedule coming out.",
  "related": "tickler",
  "sources": "week",
  "label": "Keep the idea alive"
 },
 "tickler": {
  "id": "tickler",
  "icon": "📆",
  "name": "Tickler",
  "value": "Good timing",
  "kind": "Practice · Dated reminders",
  "title": "Why think about January every day in December?",
  "why": "A note that shows up too early asks you to make the same decision over and over. Let it come back when you can act.",
  "example": "The studio opens winter bookings. Today you can finally check for an open Saturday.",
  "here": "On the date you choose, the item comes back to your Inbox. You can decide what to do with it then.",
  "cue": "A prompt or a deadline?",
  "skip": "If the application has to arrive by January 4, set Due and plan time to finish it earlier.",
  "related": "forecast",
  "sources": "reminder",
  "label": "January 4"
 },
 "reference": {
  "id": "reference",
  "icon": "🗄️",
  "name": "Reference",
  "value": "Easy access",
  "kind": "Getting Things Done · Organizing",
  "title": "Where would you look for this in six months?",
  "why": "Name the document for the moment you’ll need it. Future you may remember the room and forget who emailed the attachment.",
  "example": "“Where do the tables go?” Save “Studio floor plan” with the workshop project instead of hunting for “Attachment 3” in old mail.",
  "here": "The file can stay here. A promise to send a copy to Maya gets its own action.",
  "cue": "Did it spark an idea?",
  "skip": "Write the idea in your own words in Slipbox and link it to something you’ve learned.",
  "related": "slipbox",
  "sources": "gtd",
  "label": "Name it for the question"
 },
 "slipbox": {
  "id": "slipbox",
  "icon": "🗃️",
  "name": "Slipbox",
  "value": "Insight",
  "kind": "App view · Linked notes",
  "title": "What can two notes tell you together?",
  "why": "The useful part of a note sometimes turns up months later, when a second observation changes what the first one means.",
  "example": "“They relaxed when they saw a finished print.”<br>“Nobody picked up a tool until I did.”<br><br>Next time, make the first print together.",
  "here": "Capture a fleeting note, then turn one insight into a permanent note. Link related notes with [[Title]]. Notes stay outside your action lists.",
  "cue": "Just need the handout?",
  "skip": "Store the original in Reference.",
  "related": "reference",
  "sources": "linked",
  "label": "Two classes, one experiment"
 },
 "forecast": {
  "id": "forecast",
  "icon": "📅",
  "name": "Forecast",
  "value": "Foresight",
  "kind": "App view",
  "title": "What can move if the morning disappears?",
  "why": "A sick child, a flat tire, a meeting that runs long. The moment a plan falls apart, you need to know which dates were promises.",
  "example": "<strong>Due today</strong> · The printer needs the proof by noon.<br><strong>Planned today</strong> · You hoped to sketch the exercise.",
  "here": "",
  "cue": "If you had to move one",
  "skip": "Reschedule the sketch. Keep the cutoff visible until you send the proof or agree on a new deadline.",
  "related": "six",
  "sources": "",
  "label": "Two cards, same day"
 },
 "flagged": {
  "id": "flagged",
  "icon": "🚩",
  "name": "Flagged",
  "value": "Focus",
  "kind": "App view",
  "title": "What would you hate to overlook?",
  "why": "Your most important task might have no due date. Give it a flag so you can find it without inventing a deadline.",
  "example": "Flag the opening exercise. How it goes could decide whether a nervous beginner comes back.",
  "here": "",
  "cue": "When flags lose their meaning",
  "skip": "Clear one that no longer needs your attention. Check Matrix to see which important cards still need a plan.",
  "related": "matrix",
  "sources": "",
  "label": "Worth keeping in sight"
 },
 "nearby": {
  "id": "nearby",
  "icon": "📍",
  "name": "Nearby",
  "value": "Fewer trips",
  "kind": "App view",
  "title": "You’re already in the parking lot.",
  "why": "Before you leave, check which other errands you can finish nearby. One glance could save you the drive back.",
  "example": "You came for paper. The name tags for Saturday are two aisles over.",
  "here": "",
  "cue": "Make the next trip count",
  "skip": "Attach a place to an errand you often forget. Set an alert if you’d like a prompt when you arrive.",
  "related": "alerts",
  "sources": "",
  "label": "At the supply store"
 },
 "shelf": {
  "id": "shelf",
  "icon": "🧪",
  "name": "Shelf",
  "value": "Visibility",
  "kind": "App view",
  "title": "Which idea has been “almost ready” for a month?",
  "why": "A project can feel active because you think about it every day. Look at the last time you actually worked on it.",
  "example": "The starter kits are gathering dust. Would one former student buy a kit? One conversation could tell you more than another redesign.",
  "here": "",
  "cue": "Choose a few to watch",
  "skip": "Use Planning, Building and Selling for ideas you want to revisit. Keep the full inventory in Projects.",
  "related": "projects",
  "sources": "",
  "label": "On the Selling shelf"
 },
 "tags": {
  "id": "tags",
  "icon": "🏷️",
  "name": "Tags",
  "value": "Order",
  "kind": "App view",
  "title": "Could you make both calls now?",
  "why": "A tag can bring together work that belongs to different projects but fits the same moment.",
  "example": "Tag “Call Tess about tables” and “Confirm the print run” with Phone. Open that tag when you can talk.",
  "here": "",
  "cue": "Before creating another tag",
  "skip": "When would you reach for it? If you only need to find a word once, Search will do.",
  "related": "search",
  "sources": "",
  "label": "One quiet break"
 },
 "perspectives": {
  "id": "perspectives",
  "icon": "🔭",
  "name": "Perspectives",
  "value": "Time back",
  "kind": "App view",
  "title": "Save a question you ask every day",
  "why": "A saved Perspective runs the same filters against your current work. Tomorrow you can ask the same question and get a different answer.",
  "example": "“Which available calls take fifteen minutes or less?” Combine the Phone tag and a time estimate, then pin the view in Do.",
  "here": "",
  "cue": "Start simple",
  "skip": "If every call belongs on the list, the Phone tag alone is enough.",
  "related": "tags",
  "sources": "",
  "label": "Between meetings"
 },
 "checklists": {
  "id": "checklists",
  "icon": "☑️",
  "name": "Checklists",
  "value": "Confidence",
  "kind": "App view",
  "title": "Remember what you learned the hard way",
  "why": "Last time you tested the projector. It turned on perfectly. Then the first guest arrived, and you discovered the laptop needed an adapter.",
  "example": "“Test projector” becomes “Connect the laptop and show the first slide.” Now the check catches the problem while there’s time to fix it.",
  "here": "",
  "cue": "After the next run",
  "skip": "What nearly went wrong? Add one check for it. Save one-off work for the project.",
  "related": "projects",
  "sources": "",
  "label": "Rewrite one check"
 },
 "added": {
  "id": "added",
  "icon": "🕓",
  "name": "Last added",
  "value": "Quick recall",
  "kind": "App view",
  "title": "“I know I wrote it down this morning.”",
  "why": "You remember where you were standing, who called and how rushed you felt. The words you typed are a mystery.",
  "example": "Look under Today for the note you made after the venue called. Even a card you’ve filed can turn up here.",
  "here": "",
  "cue": "Still missing?",
  "skip": "Widen the date range or search for a distinctive word.",
  "related": "search",
  "sources": "",
  "label": "Start with when"
 },
 "events": {
  "id": "events",
  "icon": "🗓️",
  "name": "Events",
  "value": "Preparation",
  "kind": "App view",
  "title": "The class starts at ten. When does your work start?",
  "why": "A date on the calendar can hide a whole morning of setup. Work backward while there’s still time to ask for help.",
  "example": "Eighteen kits need to be out by 9:45. Does anyone have a key at nine? Ask Maya before Friday.",
  "here": "",
  "cue": "Two different commitments",
  "skip": "Put the class in Events. Put the call to Maya on your action list. Forecast shows the day they’ll share.",
  "related": "forecast",
  "sources": "",
  "label": "Saturday · 10 am"
 },
 "reading": {
  "id": "reading",
  "icon": "📚",
  "name": "Reading & watching",
  "value": "Room to read",
  "kind": "App view",
  "title": "Keep a long reading list without owing it your weekend",
  "why": "Save the titles that catch your eye in Up next. Only the ones you move to Now join your active work.",
  "example": "The woodcut article might change Saturday’s lesson. Start there. The hour-long color theory video can wait.",
  "here": "",
  "cue": "Before you close the book",
  "skip": "What would you try differently tomorrow? Save that thought in Slipbox.",
  "related": "slipbox",
  "sources": "",
  "label": "One choice for tonight"
 },
 "full": {
  "id": "full",
  "icon": "🃏",
  "name": "Full Review",
  "value": "A fresh start",
  "kind": "App view",
  "title": "Would you take this on again today?",
  "why": "A list you built last year can keep asking for time you’d spend differently now. Give each old card a fresh decision.",
  "example": "A traveling print cart made sense when the studio closed for winter. Now it’s open year-round. Do you still want to build the cart?",
  "here": "",
  "cue": "How much needs a second look?",
  "skip": "Use Full Review for a backlog. For current promises and next week’s calendar, use Weekly Review.",
  "related": "weekly",
  "sources": "",
  "label": "Eight months later"
 },
 "done": {
  "id": "done",
  "icon": "✅",
  "name": "Done",
  "value": "A record",
  "kind": "App view",
  "title": "What can you tell the team is ready?",
  "why": "As you complete tasks, the open list gets shorter. Done keeps the details you’ll want when someone asks how things are going.",
  "example": "“I sent the proof and confirmed the room. We’re still waiting for the code.” Now everyone knows where help is needed.",
  "here": "",
  "cue": "What’s still outstanding?",
  "skip": "Track the answer someone owes you in Waiting For.",
  "related": "waiting",
  "sources": "",
  "label": "Before the check-in"
 },
 "settings": {
  "id": "settings",
  "icon": "⚙️",
  "name": "Settings",
  "value": "Flexibility",
  "kind": "App view",
  "title": "When does tomorrow start for you?",
  "why": "Think of one change you make every afternoon. A default can save you that decision the next hundred times.",
  "example": "You plan at three. Set Six to open on Tomorrow from 3 pm, so the right list is waiting when you sit down.",
  "here": "",
  "cue": "Just planning early today?",
  "skip": "Choose Tomorrow in Six and leave the usual setting alone.",
  "related": "six",
  "sources": "",
  "label": "Before school pickup"
 },
 "person": {
  "id": "person",
  "icon": "👤",
  "name": "People",
  "value": "Connection",
  "kind": "App view",
  "title": "What else did you want to ask Maya?",
  "why": "It always comes back to you just after you hang up. Before the next call, look at what Maya owes you and what you want to discuss.",
  "example": "<strong>Waiting For</strong> · Has the room code arrived?<br><strong>Agenda</strong> · Which Saturdays are free next month?",
  "here": "",
  "cue": "Before a group meeting",
  "skip": "Open Waiting For to check what’s outstanding across the team.",
  "related": "waiting",
  "sources": "",
  "label": "One call, two questions"
 },
 "project": {
  "id": "project",
  "icon": "🗂️",
  "name": "Project details",
  "value": "Next steps",
  "kind": "App view",
  "title": "Who’s picking up the workbooks?",
  "why": "Read the result you promised, then read the actions under it. A missing step can be easier to spot than a late one.",
  "example": "“A complete kit at each seat” means the workbooks have to get from the printer to the studio. Name the person who’ll collect them.",
  "here": "",
  "cue": "When one action has to wait",
  "skip": "Use Tech Tree to show which work can start now and which steps need the printed books.",
  "related": "tree",
  "sources": "",
  "label": "Saturday’s workshop"
 },
 "review": {
  "id": "review",
  "icon": "🗂️",
  "name": "Projects only",
  "value": "Momentum",
  "kind": "App view",
  "title": "Which project quietly stopped moving?",
  "why": "Check the projects due for review. For each one, see if you could do the first open action without making another decision.",
  "example": "“Prepare the room” has sat for a week. Change it to “Call Tess to confirm six folding tables.” If Tess already promised an answer, set a follow-up.",
  "here": "",
  "cue": "Need a wider check?",
  "skip": "Weekly Review also covers your calendar, waiting items and future ideas.",
  "related": "weekly",
  "sources": "",
  "label": "A stalled room setup"
 },
 "search": {
  "id": "search",
  "icon": "🔍",
  "name": "Search",
  "value": "Answers",
  "kind": "App view",
  "title": "What’s the one word you remember?",
  "why": "A distinctive word can find a card even if you’ve forgotten where you filed it.",
  "example": "If you wrote “Send the proof to the printer,” try searching for “proof.”",
  "here": "",
  "cue": "Forgot the words?",
  "skip": "If you remember when you wrote it down, look in Last added.",
  "related": "added",
  "sources": "",
  "label": "For example"
 },
 "focus": {
  "id": "focus",
  "icon": "🎯",
  "name": "Focus",
  "value": "Concentration",
  "kind": "App view",
  "title": "Which part of your work belongs in this meeting?",
  "why": "Choose a folder or project to narrow the lists that support Focus. Everything else stays where you left it.",
  "example": "Focus on Studio to walk through the workshop projects together. Household errands can wait until you clear Focus.",
  "here": "",
  "cue": "Where’s the rest of my work?",
  "skip": "Clear Focus to widen the lists again. Inbox and Six always show their full lists.",
  "related": "projects",
  "sources": "",
  "label": "The studio meeting"
 },
 "alerts": {
  "id": "alerts",
  "icon": "🔔",
  "name": "Alerts",
  "value": "A timely nudge",
  "kind": "App view",
  "title": "Where’s the last good moment to remember?",
  "why": "A prompt helps most when you can still act on it. Think about the moment you usually remember too late.",
  "example": "An alert by the supply store gives you a chance to stop for name tags. A reminder at the studio means turning around.",
  "here": "",
  "cue": "Prefer to check on your own?",
  "skip": "Open Nearby before leaving a place to see other errands in the area.",
  "related": "nearby",
  "sources": "",
  "label": "On the drive to the studio"
 },
 "capture": {
  "id": "capture",
  "icon": "＋",
  "name": "Capture",
  "value": "Peace of mind",
  "kind": "App view",
  "title": "Will tomorrow’s you know what “key” means?",
  "why": "When you’re rushing, a little detail can save you a lot of detective work later.",
  "example": "“Key” becomes “Ask Maya about Saturday’s studio key.” Now you have a person to call and a reason.",
  "here": "",
  "cue": "Once you’re free",
  "skip": "Open Process Inbox. Decide what each note means while the conversation is still fresh.",
  "related": "clarify",
  "sources": "",
  "label": "Five extra seconds"
 },
 "timeboxing": {
  "id": "timeboxing",
  "name": "Timeboxing",
  "kind": "Practice · Working to a time limit",
  "icon": "⏱️",
  "value": "Boundaries",
  "title": "How long could you spend getting one slide just right?",
  "why": "You meant to design an exercise. Forty minutes later you’re still choosing a font. Before you start, decide what you want to have in hand and how much time it’s worth.",
  "here": "In Six or Timeboxing, choose “Fit in” on a card to set a start and duration. At the end, look at what you made. Finish, give it more time or decide when to come back. The card stays open until you mark it done.",
  "cue": "When the deadline is real",
  "skip": "Keep the delivery date. Reaching the end of a timebox can leave the task open.",
  "related": "daily",
  "sources": "marc box",
  "choice": {
   "question": "It’s 10 am. What will you aim for by 10:30?",
   "items": [
    [
     "Polish the entire presentation",
     "The scope is still open",
     "Half an hour can disappear into the first slide. Choose something you can test when the time is up."
    ],
    [
     "Draft one exercise a beginner can try",
     "10:00–10:30 am",
     "Write three instructions and try them once. At 10:30, stop. Could someone follow them without your help?",
     "If one step is confusing, make that the goal of a second box."
    ]
   ],
   "initial": 1
  },
  "example": ""
 }
};
const benefitLead=p=>p.kind.startsWith("App view")?"With this view you get":"With this method you get";

const featured=['six','buckets','timeboxing','inbox','projects','tree','waiting','weekly','horizons','matrix','now','daily'];
const sections=[
 ['Try a decision',['tree','timeboxing','projects','matrix','clarify']],
 ['Choose what gets your time',['six','buckets','now','daily','forecast','flagged','nearby']],
 ['Keep a promise',['inbox','capture','waiting','person','weekly','sweep','tickler']],
 ['Move a project forward',['project','plan','review','shelf','checklists','horizons']],
 ['Keep ideas for later',['someday','reference','reading','slipbox']],
 ['Find and manage work',['tags','perspectives','focus','events','alerts','added','search','done','full','settings']]
];

export { pages, sources, sections, featured, benefitLead };
