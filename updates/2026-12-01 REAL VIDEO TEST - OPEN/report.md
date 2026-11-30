# Magic Cut on real recordings — 2026-12-01

How: `npm run real-videos` (src-tauri/src/autocut/real_videos.rs): a ~7-min clip of each recording, real Parakeet +
real Claude, the user's default "Natural" pause setting, 2 runs each. Outputs (private transcripts) stay in the
git-ignored `real-out/` folder. The user's Meetings folder was only read.

## Clips

| clip | what | words | run 1 | run 2 |
|---|---|---|---|---|
| coaching | Coaching Business Talk (cz, 2 people) | 1008 | 19 cuts, 30 words, 206 s | 14 cuts, 7 words, 181 s |
| marcel | Talk with Marcel (cz, coaching) | 838 | 40 cuts, 47 words, 283 s | 37 cuts, 15 words, 269 s |
| filip | Filip Training (cz, coaching) | 453 | FAILED: Claude no answer in 300 s | 54 cuts, 40 words, 148 s |
| s1129 | 2026-11-29 18-02-51 (cz call) | 731 | 30 cuts, 6 words, 98 s | 30 cuts, 6 words, 91 s |
| s1027 | Oct 27 sales call (cz, phone) | 207 | 10 cuts, 12 words, 56 s | 11 cuts, 14 words, 47 s |
| suck | short English solo clip | 47 | 8 cuts, 6 words, 12 s | 8 cuts, 6 words, 18 s |

Cost: about $0.02–0.37 per clip run.

## Emphasis doubles — kept (the fix works)

Every run kept the doubles that are emphasis or agreement: "Ne, ne.", "Jo, jo.", "Dobře. Dobře,", "vlastně. Vlastně".

## Stutters and false starts — cut (still works)

- "nějaký ⟦jiný⟧ jiný pozor" (s1129, both runs), "s tím ⟦tím⟧ hadrem" (coaching, both runs), "⟦Je,⟧ je taková" (filip)
- "⟦časov⟧ časové", "⟦ten takový⟧ ten klas", "⟦Možná nehle,⟧ možná se potom" (coaching run 1)
- "že ⟦to ovlivňuje⟧ to ovlivňuje" (filip), "⟦To je velká událost,⟧ jako že to je velká událost" (marcel)
- abandoned sentences redone right after, e.g. "⟦Teď už je.⟧ Je to…" (marcel)

## Wrong cuts

1. **A whole sentence of the other speaker, by our "keep the last take" rule** (s1027, both runs):
   "…necháme na zítra v takovém případě. ⟦Dobře, tak já jsem to připravím večer.⟧ Tak já. Tak. Hezký večer…"
   The 2-word fragment "Tak já." matches 2 of its 2 words in the full sentence, so the lines are grouped as takes.
   Claude kept the sentence and dropped the fragment (right); `keep_last_takes` (decide.rs) then swapped them, because
   the last take always wins. **Fixed:** the rule no longer hands the keep to a last take with under half the words of
   the take Claude kept; Claude's choice stands (test `a_short_fragment_last_does_not_overrule_a_full_sentence`).
   Eval after the fix, 2 runs: 0 wrong, 0 broken; 0.990 and 0.982. Each run had one retake Claude kept both copies of
   (02 "Then the eggs go." / 01 "…the mic, honestly."). In both, the last take is the longer one, so the fix can't
   be the cause. It's Claude giving different answers from run to run.
2. **Two people greeting each other** (s1027 run 2): "⟦Dobrý den.⟧ Dobrý den." — Claude cut one and itself noted
   "could be two people greeting". Conversations with 2 speakers need speaker turns (no diarization today).

## Not wrong, though the report marks look so

Words shown inside a "Long pause" cut (e.g. "víc ⟦lidí.⟧", "pocit ⟦slabosti.⟧", "centrum ⟦v⟧ Praze") are not cut:
pauses come from the voice detector (Silero), and the audio level confirms it — silence (−53 dB) up to Silero's
speech start, speech (−20 dB) right after. Parakeet stretches a word's end over the silence after it and puts word
starts 0.1–0.4 s early, so the word looks covered. Speech itself is kept.

## Other findings

- **Timeout:** Claude took 150–283 s on 7-minute conversation clips; filip run 1 hit the 300 s limit (autocut/mod.rs)
  and failed. Full-length meetings (an hour+) will need chunking or a longer limit.
- **Runs differ a lot** on long conversations: coaching 30 vs 7 words cut, marcel 47 vs 15.
- **Czech fillers** ("eh", "ehm", "hm") aren't in the filler list (facts/fillers.rs); Parakeet rarely writes them anyway.
- Magic Cut is built for solo talking-head videos; on 2-person calls it can't tell speakers apart.
