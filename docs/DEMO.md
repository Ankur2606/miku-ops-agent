# miku demo: 1 to 2 minute video

Record at 1440x900, browser mic on, Chrome. Run `npm run dev` in `apps/web`. Use Gemini mode if the key is in, since the "Gemini capability" score rewards it. Say so on screen: the Model panel shows LIVE or OFFLINE.

| Time | Screen | Say |
| --- | --- | --- |
| 0:00 to 0:12 | Landing page top | "Ops teams in India ask questions in Hinglish, and the answers sit in English tickets and logs. A wrong confident answer in finance ops is expensive. This is miku." |
| 0:12 to 0:20 | Click Open the agent | "It is a voice-first agent built on Gemini, wrapped in a harness that enforces trust." |
| 0:20 to 0:45 | Click the mic, ask: "kal raat wala recon batch kyun fail hua?" | "Hinglish question, English sources. It answers in Hinglish and shows the exact evidence it opened: the ticket, the service log, the runbook." |
| 0:45 to 1:05 | Point at the evidence cards and the Audit trail panel | "Every citation is checked in code. If the model cites something it never opened, the answer is rejected and regenerated. Every tool call is audited." |
| 1:05 to 1:25 | Say or type: "is incident pe fault log kar do". Show the confirm card. Say "haan". | "Actions never run on their own. It reads the action back and waits for a spoken yes." |
| 1:25 to 1:40 | Ask: "failure recording dikha do" | "It can also cite keyframes from the failure screen recording, extracted with ffmpeg scene detection." |
| 1:40 to 1:55 | Ask: "salary slip kab milegi?" | "And when it has no evidence, it says so and offers a human handoff instead of guessing." |
| 1:55 to 2:00 | Right panel metrics | "Latency and cost are measured per query. Built by Team Leviathan." |

Keep it under 2:00. Post the cut on LinkedIn with #BuildwithGemini and tag Google Cloud, YourStory and Hack2skill.
