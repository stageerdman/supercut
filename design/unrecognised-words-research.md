# Missed-speech marks: what a new user thinks they mean

Author: Columbo · 2026-12-06 · Plan: `updates/2026-12-06 DETECT UNRECOGNISED WORDS - OPEN/update v3.md`.
Evidence: `updates/2026-12-06 DETECT UNRECOGNISED WORDS - OPEN/wiki.md` (Elon's measurements), the 0.1.19 build
(`src/ui/transcript.js`, `src/ui/strip-view.js`), how other transcript tools mark unclear speech.

## Summary
A first-time user reads the bare `…` as **punctuation**: "the speaker trailed off" or "a pause". Nothing tells
them speech is hiding there, so they skim past it. They read the dotted pill holding `Pros20 tisíc` as **a broken
word or a bug in the app**, not as "a guess at something we didn't catch". Neither mark does its job at a glance.

The guess doesn't earn its place on the mark. It matches the real words very rarely (1–2 exact words per test level,
out of 22–41 missed words), it is often a repeat of a neighbouring word or junk, and new users can't tell it apart
from transcript text. Playing the 1–2 seconds answers the question faster and more truthfully.

The team works on **two activities only**: (1) see that something said here wasn't caught, (2) deal with it: play
it, then cut it or type the words.

## Scope
**In:** the first time a person sees the marks in the transcript and on the timeline (0.1.19), what they think the
marks mean, what they then try to do, and whether a guess helps.

**Out, and why:**
- What Magic does with missed speech (tags, notes): backend, works, not something users see directly. One
  watch-out below.
- The detector and its thresholds (0.3 / 0.5 / 0.8 s): measured in v1, not a UX question.
- Expert, repeat use after weeks: the brief is about the first look. Repeat use is noted where it changes a score.
- Export, search, a "next missed spot" key, counters: already removed in v2 and still not needed.

## Who
- **The first-timer** (main person): just transcribed their first Czech conversation, reading the transcript to
  decide what to cut. Knows text editors and maybe CapCut. Has never been told what `…` means here.
- **The hurried creator**: wants it done tonight, skims, trusts Magic, clicks only what looks wrong.
- **The careful editor**: reads every line, wants the final video to say exactly what was said.

## How other tools do it (checked)
- Transcription style guides use a **word in brackets**: `[inaudible]` or `[inaudible 00:12:34]`, and they warn
  against mixing tags like `[inaudible]`, `[unclear]` and `???` in one file.
- Descript marks unclear audio with **inaudible / crosstalk tags** in the text.
- Human transcription guides say a guess should only be written in when the transcriber is fairly sure, and must
  always be marked as a guess.

So people who have seen transcripts before expect **a named marker**, not punctuation. An ellipsis in a transcript
already means "trailed off" or "pause". Assumption: our users haven't learned any app-specific symbol.

## Behavior table
Likelihood = how likely a new user does it. Frequency = how often, in a ~20-minute conversation with 6–7 short
spots a minute. Sorted by combined score. Where I was unsure, I took the lower score.

| # | Behavior | L | F | Reason |
|---|---|---|---|---|
| 1 | **Reads `…` as punctuation** ("they trailed off", "a pause") | 9 | 9 | An ellipsis in text means exactly that everywhere. It also looks like the speaker's own `…`. |
| 2 | **Skims past the marks** while reading | 8 | 9 | They're reading for meaning. A small grey `…` gives no reason to stop; there are 100+ in a conversation. |
| 3 | **Reads the guess pill as a transcript error or a bug** ("Pros20 tisíc? broken word") | 8 | 7 | Upright vs italic is too subtle; dotted borders are decoration. Digits glued to words look like a glitch. The pill is rarer (strong spots only), so F is lower. |
| 4 | **Clicks the mark to hear it** | 7 | 7 | The natural move in a text-based editor: click a word, the playhead jumps there. Works today, but they only do it once they suspect something. |
| 5 | **Cuts it as junk** (⌫) once they know what it is | 7 | 7 | Most spots are "um", breath or half a word (A20/A21). Only after they've understood the mark. |
| 6 | **Reads a dotted timeline block as a gap or missing media** | 6 | 7 | On a video timeline, empty-looking outlined blocks mean "nothing here" or "offline media". Lower L: many never look closely at the strip. |
| 7 | **Hovers to find out** what it is | 5 | 5 | Some hover, but the tooltip waits ~1 s and is long ("Unheard speech · 1.4 s · Probably … · Return writes it in…"). Trackpad users often click instead. |
| 8 | **Loses trust in the transcript** ("so what else did it miss?") | 6 | 3 | A raw guess like `Pros20 tisíc` makes the whole transcript look shaky. Happens once, but it sticks. |
| 9 | **Fixes the guess text** by editing it like a word | 5 | 4 | They think it's a misspelt word and try to correct it. Return opens the field with the guess, so they edit junk. |
| 10 | **Types what was said** after listening | 4 | 3 | Careful editors do it for real phrases that stay in the video. Rare: most spots get cut. |
| 11 | **Leaves it to Magic** | 5 | 4 | The hurried creator expects Magic to handle it. Magic only flags strong spots in kept lines; that works. |
| 12 | **Accepts the guess without listening** (Return, Return) | 3 | 2 | Low, but it writes wrong words into the video's transcript and exports. See watch-outs. |
| 13 | **Deletes `…` thinking it's just a stray character** | 4 | 3 | Text-editor habit: remove punctuation. It cuts real audio, without them expecting that. See watch-outs. |
| 14 | **Reports it as a bug** | 3 | 1 | The guess pill is the most likely trigger. |

### Watch out (low score, high harm)
- **#12 Accepting a wrong guess.** A wrong word goes into the transcript, captions and Magic's next run, and looks
  as trustworthy as a heard word. Any one-key "accept" makes this easy.
- **#13 Cutting audio while "removing punctuation".** If the mark looks like a character, ⌫ feels like editing text,
  not cutting a piece of the video. The mark must look like a piece of time, not a letter.
- **#8 Trust.** One junk guess on screen teaches "this transcript is shaky", which hurts goal 2 (trust every cut).
- **Magic's notes may quote the guess** ("Missed words here, maybe “ale to”"). Same junk risk, outside this team's
  part. Open question below.

## Deep dives

### 1. Reads `…` as punctuation (L9 F9)
- **Moment:** evening, laptop at the desk, right after the first transcription finishes. Coffee, one window.
- **Trigger:** the transcript appears; they start reading from the top to find the good parts.
- **Thoughts:** "Okay, it got most of it… 'takže … to je' — right, I paused there." "Lots of dots, I do say 'um'
  a lot."
- **Emotions:** before: curious, a bit nervous ("is it any good?"). During: relieved, it reads well. After: no
  emotion about the dots at all. That's the problem.
- **Expectations:** that anything the app didn't understand would be **said in words**, like `[inaudible]`, or
  would look clearly different from the text. That a mark means one thing.
- **Success:** "I can see at a glance where it missed something, and I believe the rest."
- **Friction and fears:** learning later (in the export) that a phrase was there and they never noticed. "Why didn't
  it tell me?"
- **Insight:** the mark must not look like punctuation. It has to say **"something was said here"** without being
  learned, and stay quiet enough that 6 a minute don't break the text.

### 2. Skims past the marks (L8 F9)
- **Moment:** same session, 5 minutes in, now scrolling faster to get to the end.
- **Trigger:** none. They're reading for content, not hunting for problems.
- **Thoughts:** "Fine, fine, fine. Cut that rambling part. Next."
- **Emotions:** focused, a bit impatient. Anything that interrupts reading feels like noise.
- **Expectations:** the text reads like text. Problems that matter stand out by themselves; small ones don't nag.
- **Success:** they notice the one missed phrase that matters and nothing else stops them.
- **Friction and fears:** a row of boxes in every sentence ("is the whole thing broken?"); or the opposite, nothing
  stands out and they miss what matters.
- **Insight:** the mark must be readable **at a glance while skimming**, without demanding attention. Calm but not
  invisible. How loud a mark is may depend on how long the missed piece is; how it **looks** should stay one thing.

### 3. Reads the guess pill as an error or a bug (L8 F7)
- **Moment:** halfway through a conversation; they hit a dotted box saying `Pros20 tisíc`.
- **Trigger:** it's the oddest thing on the screen; the eye goes to it.
- **Thoughts:** "Pros20 tisíc? That's not what I said. Is that a typo? Did the transcription break?" Rarely:
  "Oh, it's a guess."
- **Emotions:** confusion, then doubt. If they then play it and hear something else: annoyance ("so it's wrong").
- **Expectations:** text on screen is what was said. If the app isn't sure, it says **"not sure"** in plain words.
- **Success:** they never see junk presented as speech.
- **Friction and fears:** wrong words that look like words; italics they don't notice; having to learn that a
  dotted border means "guess".
- **Insight:** a guess shown on the mark costs more than it gives. Drop it (decision below).

### 4. Clicks the mark to hear it (L7 F7)
- **Moment:** they've noticed a mark in a line they want to keep.
- **Trigger:** "did I say something important there?"
- **Thoughts:** "Let me just hear it."
- **Emotions:** a small worry before; relief or "ah, just an um" after. Quick.
- **Expectations:** one click, the playhead jumps there, it plays (or space plays). Under a second. They hear the
  missed bit with a little of what's around it.
- **Success:** they know what it was in 2 seconds, without reading anything.
- **Friction and fears:** a click that only selects and nothing plays; having to find the spot on the timeline
  again; a long tooltip in the way.
- **Insight:** **hearing it is the real answer** to "what was that?". It's faster and truer than any guess. The mark
  has to invite this.

### 5. Cuts it as junk (L7 F7)
- **Moment:** they've played it; it was "eee" or a half-word.
- **Trigger:** "that can go."
- **Thoughts:** "Delete." Same as for any word they don't want.
- **Emotions:** satisfied, in control.
- **Expectations:** the same ⌫ as on words; it shows struck like a cut word; undo works.
- **Success:** gone in one key, the line now plays cleanly.
- **Friction and fears:** a different gesture for marks than for words; not seeing that it was cut.
- **Insight:** keep the gestures exactly as on words. Already true in 0.1.19; the new mark must not lose it.

### 6. Reads the dotted timeline block as a gap (L6 F7, kept for the timeline half of the work)
- **Moment:** zoomed out on the strip, looking for where to trim.
- **Trigger:** a dotted outlined block between filled word blocks.
- **Thoughts:** "Is that a gap? Missing audio? A placeholder?"
- **Emotions:** mild unease; they might cut it thinking it's dead air, or avoid it.
- **Expectations:** the strip shows the same thing as the transcript, in the same visual language.
- **Success:** a missed spot on the strip is obviously the same thing as the mark in the text.
- **Insight:** one mark, the same in both places. It must never look like silence or a gap.

## Does a guess ever earn its place?
**No, not on the mark.** Reasons:
1. **It is rarely right.** In the mumble tests (per muffling level, 22–41 dropped words) the second listen gave
   any words back for 10–12, and the **exact** word only 1–2 times. In real recordings it often repeats a neighbour or produces junk like
   `Pros20 tisíc`.
2. **New users can't tell it from a heard word** (behavior 3). Italic and a dotted border are learned signals.
3. **It invites the harmful shortcut** (watch-out 12): Return, Return writes wrong words in.
4. **Playing is better:** the spots are 0.3–4 s long. Hearing them answers the question in about the time it takes
   to read the guess.

Where the guess may still help: Magic reading it as a hint (backend, unchanged). Whether Magic's notes should
quote it to the user is an open question for the orchestrator, not for this redesign.

If the team ever brings a guess back, it must look like a question, not a word ("maybe: …"), and never be one key
away from being written in.

## Key insights
1. **`…` means "pause" to everyone.** The mark must say "something was said here" in its own right.
2. **One mark, one meaning, everywhere.** Transcript and timeline look alike; faint vs strong should not be two
   different-looking things a newcomer must learn.
3. **Play is the main action, cut is the most common result**, typing is rare. The mark exists to lead to play.
4. **Plain words beat symbols** for a first look: other tools use `[inaudible]`, and a short label or hover in
   everyday words does what the dotted border can't.
5. **No guess on the mark.** Junk text on screen costs trust.

## Open questions
| # | Question | Assumption for now | How we'll know |
|---|---|---|---|
| R1 | Should Magic's notes still quote the guess ("maybe “ale to”")? | Out of this team's scope; leave as is | Ask the orchestrator; watch notes in real use |
| R2 | Do users read "missed" or "unheard" more easily (Czech users reading English UI)? | Plain everyday word wins; Jony picks | Ask one real user after Phase 3 |
| R3 | With no guess shown, does the second listen still pay for itself? | Yes, Magic uses it | Phase 6 of v2 counts |
| R4 | Is the mark still calm at 6–7 a minute? | Must be checked in the window | Phase 3 window check |

## Handoff to Jony
Design for these two activities only:
1. **Notice** that something said here wasn't caught.
2. **Deal with it:** play it, then cut it or type the words.
