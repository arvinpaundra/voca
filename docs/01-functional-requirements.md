# 01 — Functional Requirements (MVP)

Priority uses MoSCoW: **M**ust, **S**hould, **C**ould, **W**on't (in the MVP). Requirement IDs (`FR-x`) are referenced throughout the other docs.

## Actors

- **Visitor**: not signed in. Can only see the landing and sign-in page.
- **Learner**: a signed-in user who owns decks and studies them.
- **Publisher**: a Learner who has made a deck public. This is a role, not a separate account.

---

## FR-1 Spaced repetition study (M)

Works like Anki: each word has its own memory state, and the scheduler decides when it is due next.

- The scheduler uses FSRS-6 ([04](04-scheduling.md)). Each Learner has a desired retention setting (default 0.90, range 0.80–0.95).
- Learners answer **multiple-choice** questions in a chosen **Drill** (FR-17): they see the prompt (for example the term, or its pinyin) and pick the correct answer (for example the meaning, or its hiragana) from 4 options.
- The answer is turned into an FSRS rating automatically:
  - Wrong → `Again`
  - Correct but slow → `Hard`
  - Correct → `Good`
- New cards are tracked against a daily target (setting "New cards per day", default 20/day). A card is one word in one drill. The target never limits a session (FR-36).

**Acceptance**
- After an answer, the word's `due`, `stability`, and `difficulty` are updated in the same transaction that writes the review log.
- Only the first attempt at a word in a session is rated. A word answered `Again` becomes due no earlier than the next study day. Retries within the session (FR-13) do not change the schedule.

## FR-2 Decks (M)

A deck is the grouping unit: a named, ordered collection of words in one term language.

- Create, rename, describe, and delete decks. Deleting asks for confirmation, then hides the deck and its words everywhere, including Community. Deletes are soft (`deleted_at`): the review history is kept, but no restore UI is offered in the MVP.
- Each deck declares `termLang` and `meaningLang` as BCP-47 tags (e.g. `ja`, `zh-Hans`, `en`).
- Add, edit, and delete words manually.
- On a deck page, clicking or tapping anywhere on a word's row opens a modal with all of its information: the term, reading, meaning, example and notes, and the per-word analytics of FR-6. The row's own edit and delete buttons open the editor or the delete confirmation instead. The modal is view only; its one action is "Full details", to the word page. Closing it (✕, Esc, or a tap outside) leaves the Learner on the deck page at the same scroll position.
- In a Community deck preview (FR-5), clicking anywhere on a word's row opens the same modal, view only: the word's content, without analytics, edit, delete or "Full details".
- **Won't:** nested decks, tags. Revisit if users ask for them.

**Acceptance**
- Clicking anywhere on a word's row on a deck page, its meaning as well as its term, opens its modal, and the URL stays on the deck page.
- The row's edit and delete buttons open the editor or the delete confirmation, never the modal.
- The modal shows the term, reading, meaning, example and notes, and leaves out an empty field rather than showing it blank. For the Learner's own deck it also shows the FR-6 metrics.
- The modal offers no edit or delete.
- "Full details" opens the word page, which still works as before.
- Closing the modal returns to the deck page at the same scroll position.
- In a Community deck preview, clicking anywhere on a word's row opens the modal, which shows only the word's content and offers no edit, delete or "Full details".

## FR-3 Language-agnostic content (M)

- A word has `term`, an optional `reading` (hiragana for ja, pinyin for zh; see FR-16), `meaning`, an optional `example`, and optional `notes`.
- All text is stored as Unicode NFC. Duplicates are detected with an NFKC + case-folded key, so `ｶﾀｶﾅ` and `カタカナ` collide and `Apple` and `apple` collide.
- The UI renders text with the correct `lang` attribute, so browsers choose the right CJK glyphs (Japanese 直 is drawn differently from Chinese 直). Readings render as `<ruby>` when present.
- Right-to-left scripts (ar, he, fa) render with `dir="auto"`.
- There is no per-language logic in the domain. Language only affects rendering and similarity (FR-12).

## FR-4 CSV batch import (M)

- Upload a UTF-8 CSV file of up to **5 MB** into an existing deck.
- Columns: `term,meaning[,reading][,example][,notes]`, with a required header row. `reading` takes hiragana for ja and pinyin for zh. `hiragana`, `pinyin`, and `jyutping` are accepted as aliases for `reading`. Columns with other names are matched by the Learner before importing (FR-35). See [09](09-csv-import.md).
- The import is **all-or-nothing**. If any row is invalid, nothing is imported and the first 100 errors are returned with their row numbers.
- Rows that duplicate an existing word in the deck (same normalized term + reading) are skipped and counted, not treated as errors.
- **Should:** export a deck to CSV in the same format, so data round-trips.

## FR-5 Community decks (M)

**Changed by FR-42:** the author's name and photo come from their SSO account.

- Decks are `private` by default. The owner can **publish** (make public) or **unpublish** a deck at any time.
- Any Learner can browse public decks, search them by title, filter by language, and sort by newest or most forked.
- Learners can preview up to 20 words of a public deck.
- **Fork**: copies the deck and all of its words into the Learner's library as a new private deck with fresh study state. Later changes by the original owner do not affect forks.
- The deck page shows a fork count and "forked from" attribution.
- **Won't:** ratings, comments, reports or moderation queue. An admin can unpublish a deck directly in the database.

## FR-6 Per-word analytics (M)

The word detail page shows the metrics defined in [10](10-analytics.md):

- Recall probability now and memory stability
- Difficulty, accuracy, lapses, and review count
- Average answer time
- Maturity
- Next due date
- A review history timeline
- **"Confused with"**: the wrong options this word's learner picked most often

A deck summary shows counts by maturity, a due forecast for the next 7 days, and true retention.

Layout on the word page:
- In Effort and fluency, every number in a row starts on the same line; labels sit under their numbers and wrap without moving any number. Three columns on desktop, two on a phone. Accuracy keeps the label "accuracy" with "N% last 10" as a second, fainter line.
- The paired lines become four facts, one per line: Easy mode accuracy, Hard mode accuracy, First seen, Last reviewed. A mode with no answers reads "No answers yet", never "—".
- History stays a table on desktop. At 640 px and narrower, each attempt is one block: the date and time with "Right · Good" (or "Wrong · Again") on the first line, and "2.8s · recall 88% · next in 12d" on the second; no column header. A first attempt with no prediction reads "recall —".

**Acceptance**
- At 390 px, in WebKit and Chromium, the six Effort and fluency numbers in each row share the same top edge, including when a label wraps to two lines.
- Easy and hard mode accuracy show as two separate lines; a mode with no answers reads "No answers yet".
- At 390 px, each history attempt shows on exactly two lines with its date, result, rating, time, predicted recall and interval, there is no column header, and the page has no horizontal scroll. At 1280 px, History is the six-column table.

## FR-7 Notification panel (M)

- A bell in the header opens a panel listing:
  - each deck with words due now (due count, overdue count)
  - hard words that are due
  - new cards still available today, whatever the daily target (FR-36), **capped by the words that actually have no Card yet**, so the
    count is never a promise the decks can't keep
  - about how long the queue will take, from the Learner's own pace ([10](10-analytics.md))
- The panel is computed on request and nothing is stored. It refreshes when the window gains focus and every 5 minutes while the tab is visible.
- **Won't:** email, web push, OS notifications.

## FR-8 Hard Words (M)

- The Learner can mark or unmark a word as **hard** in a specific Drill: from the session result screen (the session's drill) or from the word page (one toggle per drill already studied).
- The app **suggests** a word as hard when it becomes a leech (lapses ≥ 4). Suggesting means a badge with one-click marking, not automatic marking.
- A **Hard Words** view lists all hard words across decks. The Learner can start a study session scoped to hard words. Hard words are scheduled normally; the view only filters them.

## FR-9 Timezone-agnostic due dates (M)

- Every timestamp is stored in UTC.
- Each Learner has an IANA timezone (detected from the browser on first sign-in, editable) and a day-start hour (default 04:00, the same as Anki).
- "Due today" means due before the Learner's next day start in their timezone.
- Changing the timezone never moves stored due instants. It only changes which local day they fall on. Behavior across DST changes is defined in [04](04-scheduling.md).

## FR-10 Google sign-in & token refresh (M)

**Changed by FR-42:** sign-in goes through the platform's SSO instead of Google, and signing out ends the SSO sign-in too.

- Sign in with Google. The first sign-in creates the account, so there is no separate registration form.
- The API issues an access token (15 min) and a refresh token (30 days, rotated on every use).
- The frontend refreshes silently. If a refresh token is reused, its whole token family is revoked (theft detection).
- Signing out revokes the token's whole family ([08](08-auth.md)).
- No cookies. See [08](08-auth.md).

## FR-11 Session size (M)

- Session size is chosen from **7, 10, 15, or 20** cards (FR-39). The last choice is remembered as the default.
- If fewer cards are due than the chosen size, the session is filled with new cards (FR-36). If the session is still short, the smaller session is served with a notice.
- A session always holds at least one word. When nothing is due and no new word is left, no session is created and the
  app says so instead (`NothingToStudy`), rather than opening an empty session.

## FR-12 Easy / Hard mode (M, can be cut)

- **Easy**: the 3 distractors are random answers (in the drill's answer field) from the same deck.
- **Hard**: the distractors are the most **similar** ones: look-alike or sound-alike terms for meaning drills, and similar hiragana or pinyin, or look-alike kanji and hanzi, for reading drills. See [05](05-study-sessions.md) and [14](14-drills.md).
- If there are not enough similar candidates, random distractors fill the gap.
- Cost estimate: about 1 day of backend work. It is kept in the MVP because it is pure, cheap to compute, and needs no extra tables.

## FR-13 Picked once, retried until correct (M)

- **Picked once:** a card is selected at most once for a session, so the `size` session cards are distinct. A word can come once per selected drill (FR-39).
- **Correct answers never return:** once a card is answered correctly, it does not come back in this session.
- **Wrong answers come back:** a wrong card reappears in the same drill (about 3 questions later, with freshly shuffled options) until the Learner answers it correctly.
- **Only the first attempt affects scheduling.** Retries are practice: they are recorded for analytics but do not change the card's due date or memory state.
- The session completes when every session card has been answered correctly. The Learner can end it early at any time.
- A Learner has **at most one active session**. Starting a new one abandons the previous one.
- Full design: [05](05-study-sessions.md).

## FR-16 Reading per language (M)

- A word has `term`, an optional `reading`, and `meaning`. There is no romanization field; nothing is forced into Latin script.
- What `reading` holds follows the language:
  - **ja:** hiragana, for kanji terms (食べる → たべる) and katakana terms (コーヒー → こーひー). Hiragana-only words leave it empty.
  - **zh:** pinyin with tone marks.
  - **yue:** jyutping.
  - **Other languages:** optional.
- Labels follow the language: Word / Kana for ja (FR-34), and Hanzi / Pinyin for zh.

## FR-17 Drills: choose the direction before each session (M)

- Before starting a session, the Learner picks **one or more Drills** (directions), along with the size (FR-11) and the mode (FR-12). A session can mix directions.
- There are four drills in every language. Labels are shown per language, using ja and zh as examples:
  - **term_meaning:** Word → Meaning (Hanzi → Meaning)
  - **meaning_term:** Meaning → Word (Meaning → Hanzi)
  - **term_reading:** Word → Kana (Hanzi → Pinyin)
  - **reading_term:** Kana → Word (Pinyin → Hanzi)
- The reading drills apply only to words that have a reading.
- Only drills that apply to at least one word in the deck are listed, each with today's due and new counts. The default is the set last used for that deck.
- **Each (word, drill) is scheduled independently.** The daily new-card target counts each (word, drill) once, on its first review (FR-36).
- **Mixed sessions:** each question shows its own direction label. A word can appear once in each selected direction (FR-39). Full design: [14](14-drills.md).
- **No reading hints:** a question's prompt and its options never show a word's reading as ruby. The reading appears only where it is the prompt (`reading_term`) or the answer (`term_reading`). Once a question is answered, the feedback shows the word's reading.

**Acceptance**
- No `term_meaning` or `meaning_term` question shows a reading, in its prompt or its options, before it is answered.
- After any answer to a word that has a reading, the feedback shows that reading.

## FR-14 Sound effects (M)

- Short synthesized sounds (Web Audio API, no audio files) play for these session events: start, option tap, correct, wrong, retry appears, and session complete.
- A mute toggle is remembered per device. Every sound has a matching visual cue, so muting loses no information.

## FR-15 Slugs instead of IDs (M)

- The API and UI never expose internal IDs. Every resource is addressed by a **slug**: a random uppercase string with no prefix, whose length depends on the model.
  - Learner: 8 characters
  - Deck: 10 characters, for example `/decks/TQ7KM2PV9X`
  - Word: 12 characters
  - Session: 14 characters
- Internally, all keys are `bigint`. See [06](06-data-model.md).

## FR-18 Study activity heatmap (M)

- The home screen shows one month at a time as a calendar heatmap: one square per day, 7 columns, Sunday first. It opens on the current month.
- **‹ / ›** switch months. **›** is disabled on the current month, so future months can't be opened. **‹** is disabled on the month the Learner signed up.
- Days later than today in the current month are drawn as empty outlines, with no count.
- A square's shade shows how many reviews (first attempts) the Learner did that day, in 5 levels: none, then quartiles of that month's active days, the same way GitHub shades contributions.
- Days follow the study day (timezone and `dayStartHour`, FR-9), so a review at 01:00 on 1 Dec with `dayStartHour = 4` counts for 30 Nov.
- Hovering a square shows "23 reviews · Tue, 4 Nov 2026". The header shows the month's total.
- History is kept when a deck is deleted, so the heatmap never loses days.

## FR-19 Dashboard (M)

The signed-in home at `/app`, top to bottom:
- **Streak:** consecutive study days, with a nudge to study today when today has no review yet.
- **Today:** due, overdue, hard words due and new words available, with a Start studying button (FR-7's counts).
- **Activity:** the heatmap (FR-18).
- **Progress:** cards by maturity (new, learning, mature), true retention and calibration over 30 days, reviews per day over 30 days, and the due forecast for the next 7 study days.
- **My decks:** each deck with its languages, word count and due count.
- **Backlog hint:** when a deck that isn't snoozed (FR-20) has a big backlog, a hint above Today names it, e.g. "Japanese N4 has 84 words due. You can snooze a deck from its page." A big backlog means more due words than 3 × the Learner's remembered session size (FR-11), and never fewer than 30. When several decks qualify, one hint lists them all: "2 decks have a lot of words due:", one line per deck ("DAY 7 N3 · 112 words due"), largest due count first, then "You can snooze a deck from its page." on its own line. At most 5 decks are listed; when more qualify, the lead line counts them all ("8 decks have a lot of words due:") and a last line "and 3 more decks" ("and 1 more deck") links to My decks. Each deck title links to its deck page, where it can be snoozed. The hint is one column of text at every width, and a long deck title wraps inside it. It has no button and no dismiss. It goes away once no deck qualifies.
- **Won't:** tags, weekly chart, "words mastered", "best deck". They need definitions the data model does not have.

**Changed by FR-41:** on screens 1024 px wide and wider, the backlog hint shows a decorative illustration in its empty space, and My decks lists snoozed decks after the others.

**Acceptance**
- With a remembered session size of 20, a deck with 61 due words shows the hint and a deck with 60 shows none. With a size of 7, the threshold is 30, not 21.
- The count is every due word in the deck, overdue or not.
- A snoozed deck never appears in the hint, whatever its due count.
- When two or more decks qualify, exactly one hint is shown, and it lists each of them with its due count, one deck per line, largest due count first; ties keep the order of My decks.
- At 390 px and 320 px wide, every line of the hint starts at the same left edge (no text sits beside other text), and a 60-character deck title shows in full.
- The hint has no button or dismiss control, and it is gone on the next load once no deck qualifies.
- Each listed deck title opens that deck's page.
- With 8 qualifying decks, the hint reads "8 decks have a lot of words due:", lists the 5 with the most due words, and ends the list with "and 3 more decks", which opens My decks. With 6, it reads "and 1 more deck". With 5 or fewer, there is no such line.

## FR-20 Deck snooze (S)

A Learner who falls behind watches the due count keep growing, and the number alone can make them quit. Snoozing sets chosen decks aside, so the counts they are nagged with stay at a size they can face.

- From the deck page, or by selecting several decks in the library, the Learner snoozes them for **1, 3, 7 or 14 days**, or **until unsnoozed** (no end date). They can unsnooze at any time.
- While a deck is snoozed, its words are left out of the notification panel (FR-7), the dashboard's Today counts and Start studying (FR-19), the Hard Words view and its session (FR-8), and the new-word allowance.
- Snooze only hides. Due dates do not move, so a deck's backlog is still there when it comes back.
- A snoozed deck shows "Snoozed until <date>" (or "Snoozed" with no end date) in the library and on its deck page.
- The Learner can still start a session from a snoozed deck's own page; it works as for any other deck.
- A timed snooze ends at the Learner's day start (FR-9) on its end date.
- In select mode, a tap or click anywhere on a deck row ticks or unticks it and never opens the deck page. The Learner leaves select mode (Done) to open a deck.
- **Won't:** snoozing a single word.

**Changed by FR-41:** the library and the dashboard's My decks list snoozed decks after every deck that isn't snoozed.

**Acceptance**
- While a deck is snoozed, its words add 0 to the counts in the notification panel and on the dashboard, and are never picked for a session started from the dashboard or from Hard Words.
- Unsnoozing, or reaching the end of a timed snooze, brings the deck's words back into those counts on the next request.
- A snooze with no end date lasts until the Learner unsnoozes.
- Snoozing and unsnoozing never change any word's `due`, `stability` or `difficulty`.
- A session started from a snoozed deck's page serves its words as it would without the snooze.
- In select mode, a tap anywhere on a deck row changes only that row's tick, and the page stays on the library. Outside select mode, a tap on a row opens the deck page.

## FR-21 Flashcards (S)

Sometimes a Learner wants to flip through a deck without the pressure of a graded quiz. Flashcards are a light way to go over the words.

- From a deck page, the Learner starts flashcards with **7, 10, 15 or 20** words, or **all** of the deck's words. The words are picked and ordered at random, with a fresh shuffle every run.
- The front shows the term only, without its reading. A tap or click flips the card with a turn animation, and the back shows the reading, meaning, example and notes, but never the term, even for a word with no reading. The animation always plays.
- Swipe right (or →) means "remembered", and swipe left (or ←) means "not yet". Buttons do the same, for mouse users and for accessibility.
- One pass: every card is shown once, and "not yet" cards do not come back within the run.
- **Back** returns to the previous card and undoes its swipe, all the way to the first card.
- At the end, a summary shows the remembered and not-yet counts.
- Flashcards are practice only. Swipes are not stored and do not touch scheduling, analytics, the heatmap or the streak.
- **Won't:** grading, timers, multiple choice, or saving a run to resume later.

**Acceptance**
- A run with size N (or all) shows min(N, deck word count) distinct words, each exactly once. Two runs of a deck of 3 or more words can come in different orders.
- The front never shows the reading. After a flip, the card shows the reading, meaning and any example and notes, and never the term.
- Every flip, to the back and back to the front, plays the turn animation.
- After k swipes, pressing Back k times returns to the first card, and the summary counts only the swipes that are left.
- A flashcard run never changes any word's `due`, `stability` or `difficulty`, adds no review, and leaves the heatmap and streak unchanged.

## FR-22 Release (M)

**Changed by FR-42:** the checklist registers Voca at the SSO and retires the Google OAuth client, and the owner runs a one-time script that links existing accounts.

The owner needs to ship Voca to `voca.arvinpaundra.xyz`, and every later version, in one repeatable step. A broken build must never take down the working version. The first release also replaces the old Voca (the Go API at `vocaapi.arvinpaundra.dev`) and leaves nothing of it behind.

- The owner releases by pushing a version tag `vX.Y.Z` on a master commit. Nothing else deploys; merging to master does not.
- One release ships the API and the web app together, from the same commit. Both are served from `voca.arvinpaundra.xyz`, with the API under `/api`.
- A release runs only if that commit's CI `verify` passed. Otherwise nothing is deployed and the release is marked failed.
- A release replaces the running version with no failed requests. If the new API never becomes healthy, the previous version keeps serving and the release is marked failed.
- Production secrets live only in GitHub repository secrets. They are applied on every release and never committed.
- The owner rolls back by re-running the release for an older tag.
- Voca keeps a first-release checklist of its own: the one-time steps only the owner does, each with its command or the place to do it. It starts by setting the default kubectl context to `kube-oci` before any cluster command. It then covers removing the old Voca from the cluster (its deployment, service, ingress, secret and config), deleting the `vocaapi.arvinpaundra.dev` DNS record, dropping the old database and role, and creating a fresh, empty database. It ends with the Google OAuth redirect URIs, the GitHub secrets and the Cloudflare setup.
- The new Voca starts with an empty database. No users, decks or progress move from the old app.
- **Won't:** a staging environment, preview deploys per PR, automatic rollback, changelog generation, or migrating data from the old app.

**Acceptance**
- Pushing `v1.0.0` on a green master commit ends with `GET https://voca.arvinpaundra.xyz/api/healthz` → 204, and the page at `https://voca.arvinpaundra.xyz` is built from that commit.
- Pushing a tag on a commit whose `verify` failed deploys nothing, and the running version is unchanged.
- During a successful release, `GET /api/healthz` keeps answering 204.
- A release whose API never becomes healthy leaves the previous version answering 204, and the workflow run fails.
- No production secret value appears in the repository or in the workflow logs.
- Re-running the release for the previous tag restores that version.
- After the first release, `vocaapi.arvinpaundra.dev` no longer resolves, the cluster holds no resource of the old app, and the old database and role no longer exist.

---

## FR-23 Landing page for signed-in Learners (M)

The landing page ignores that the Learner is signed in, and its hero stretches the full width on large screens.

- The hero section keeps the same maximum width as the sections below it, centred, at every screen width.
- A signed-in Learner sees "Open app" in the header, leading to the Dashboard (FR-19), instead of "Sign in". "Start learning" also leads to the Dashboard.
- **Won't:** redirect a signed-in Learner away from `/`; the landing stays reachable.

**Acceptance**
- At 1920px wide, the hero's left and right edges line up with those of the section below it.
- A signed-in Learner on `/` sees no "Sign in" button; "Open app" and "Start learning" open the Dashboard.
- A Visitor sees "Sign in" as before.

## FR-24 Session survives a reload (S)

Extends FR-10. Every page load calls refresh today, even while the access token is still valid.

- The access token is stored alongside the refresh token, so a reload reuses it until it expires.
- A refresh happens only when the access token is missing, expired, or rejected by the API.

**Acceptance**
- Reloading within 15 minutes of the last refresh makes no call to the refresh endpoint.
- Reloading after the access token expired makes exactly one refresh call, and the Learner stays signed in.
- Signing out removes both tokens; after a reload the Learner is signed out.

## FR-25 CSV import template (S)

**Replaced by FR-35**: the import modal no longer offers a template; any header works once its columns are matched.

Extends FR-4. Learners shouldn't have to guess the CSV format.

- The Import CSV modal offers "Download template": `voca-template.csv`, the canonical header row `term,meaning,reading,example,notes` and nothing else.
- **Won't:** example rows, per-language aliases in the header.

**Acceptance**
- The downloaded file is UTF-8 and contains exactly the line `term,meaning,reading,example,notes`.
- Importing the template unchanged succeeds with 0 words added.

## FR-26 Add several words at once (S)

Extends FR-2. Adding words one by one is slow.

- The Add word modal holds a list of words. "Add another" appends a word with the same fields as today.
- Each word folds like an accordion: folded, it shows a one-line summary (term · meaning); only the word being edited is open.
- A word can be removed from the list before saving. One "Add N words" button saves them all.
- The list holds at most **50** words.
- Saving is all-or-nothing: an invalid word, or one duplicating a word in the deck or elsewhere in the list, is marked and opened, and nothing is saved until every error is fixed.

**Acceptance**
- Adding 3 valid words saves all 3; the deck shows 3 new rows.
- With 1 invalid word among 3, none are saved and the invalid word is open with its error shown.
- Two words in the list with the same term and reading are both flagged as duplicates, and nothing is saved.
- With 50 words in the list, "Add another" is disabled.

## FR-27 Foldable directions in the word modal (S)

Extends FR-2 and FR-6. The word modal shows five metrics for each of up to four directions at once, which overwhelms.

- Each direction's metrics sit in their own foldable section. Folded, it shows the direction label and its recall now; unfolded, every metric as today.
- All directions start folded.
- A thin divider separates the word's content (term, reading, meaning, example, notes) from its stats. Below it, the directions sit under a "Word stats" heading in one bordered list. Each folded row shows the label, its stage badge (New, Learning or Mature, as on the word page), a bar filled to the recall-now percentage, the percentage and a chevron, and the whole row opens or folds it. Several rows can be open at once.
- A direction not studied yet shows an empty bar and "—"; opened, it reads "Not studied yet. It shows here after its first review."
- While the metrics load, the list shows placeholder rows; if they fail, "The word's metrics could not be loaded." under the heading.
- **Won't:** change the metrics themselves, or the word page.

**Acceptance**
- Opening the word modal shows every direction folded, each with its label and recall-now percentage.
- On the Learner's own deck, a divider and the "Word stats" heading sit between the word's content and its directions; a Community preview shows neither.
- Each folded row shows its stage badge and a bar whose filled share equals its recall now (82% fills 82%), and the whole row is one control that reports whether it is open.
- A direction with no recall now shows "—" and an empty bar, and unfolds to "Not studied yet. It shows here after its first review."
- Unfolding a direction shows its recall now, stability, lapses, reviews and accuracy; folding hides them again.
- The word page shows every FR-6 metric unchanged.

## FR-28 Deck list and Add words fixes (M)

Extends FR-2, FR-20 and FR-26. A deck's words can't be scrolled, the Add word modal can't be scrolled either and draws doubled borders, and cleaning up several decks means deleting them one by one.

- On a deck page, every word row can be reached by scrolling, however many words the deck has.
- In library select mode the actions are **Snooze**, **Unsnooze** and **Delete**; Delete is a danger button.
- Delete asks for confirmation naming how many decks will go, then deletes each selected deck as a single delete does (FR-2).
- In the Add word modal, adjacent words are separated by one border line, never two stacked.
- Clicking a word's header toggles it: a folded word opens, the open word folds. Every word can be folded at once.
- A folded word with no term and no meaning shows an **Empty** badge instead of a summary. A word with only one of them shows that one alone, with no stray separator.
- When the word list is taller than the modal, the list scrolls inside it and the "Add N words" button stays pinned at the bottom.
- **Won't:** undo of a bulk delete, a restore UI.

**Acceptance**
- In a deck with 29 words, the 29th row can be scrolled to and clicked, on desktop and at phone width.
- Selecting 3 decks and confirming Delete removes all 3 from the library, the dashboard and Community. Cancelling removes none.
- Unsnooze in select mode unsnoozes every selected snoozed deck and leaves the others unchanged.
- In the Add word modal, clicking the open word's header leaves 0 words open; clicking a folded word's header opens it.
- With 50 words in the list, the 50th can be scrolled to and opened, and "Add N words" stays visible throughout.
- Adjacent words never show a doubled border.
- A folded word with no term and no meaning shows "Empty"; one with only a term shows just the term.

## FR-29 Import several decks at once (S)

Extends FR-4. A Learner moving a collection into Voca has one file per deck; creating each deck and importing into it one at a time is tedious.

- From the library, "Import decks" takes up to **50** CSV files at once, totalling at most **50 MB**, each in the FR-4 format and within its limits.
- The Learner picks `termLang` and `meaningLang` once, with the same language picker as creating a deck: the offered languages, plus "Other…" for typing any language tag. Every deck in the batch uses them. Nothing is detected from the files.
- Each file becomes a new deck named after the file without its extension (`N5 verbs.csv` → `N5 verbs`). A name already used by another deck is allowed.
- A header-only file creates an empty deck.
- Each file is all-or-nothing on its own (FR-4): an invalid file creates no deck, and the other files still do.
- The import runs in the background. Its progress (files done out of total, the current file) is visible from any page and updates live, without a reload.
- Progress and the final per-file result survive a reload and a sign-out and sign-in, until the Learner dismisses them. The result shows, per file, the deck created with N words added and M duplicates skipped, or its errors.
- The Learner can start another batch while one is running; each batch shows its own progress.
- **Won't:** a language per file, language detection, cancelling a running batch, importing into existing decks (FR-4 covers that).

**Acceptance**
- Importing 5 valid files creates 5 decks, each named after its file and with the chosen languages.
- The Import decks language pickers offer the same languages as the create-deck modal, and "Other…" accepts a typed tag such as `yue`.
- Progress updates without a reload while the Learner moves between pages, and reaches 5/5.
- A file with an invalid row creates no deck and lists up to 100 errors with row numbers; the other files' decks are created.
- A header-only file creates a deck with 0 words.
- A file named like an existing deck creates a second deck with that name.
- More than 50 files, or files totalling more than 50 MB, are refused before anything is imported.
- After a reload, and after signing out and in, a running batch still shows its progress, and a finished one its result until dismissed.
- Two batches started back to back both complete, each with its own progress.

## FR-30 Choose the word font (S)

Extends FR-3. The default font makes kanji, kana and hangul hard to read; Learners need a typeface that shows their strokes clearly. Alphabetic text already reads well in the app font.

- In the settings, the Learner picks the font for word content from a fixed list of styles: **System default**, **Sans**, **Serif**, **Rounded**, **Handwriting** (textbook stroke forms).
- The style applies only to word content in a CJK language: Japanese (kanji, hiragana, katakana), Chinese (`zh-Hans`, `zh-Hant`) and Korean. Content in any other language (`en`, `id`, right-to-left scripts, …) always uses the app font, whatever style is chosen.
- It covers all of a word's content (term, reading, meaning, example, notes) that is in a CJK language, wherever it is shown: the deck page, the word modal, the word page, study sessions and flashcards. FR-34 narrows this to CJK characters only.
- The choice is remembered on that device; a new device starts with System default.
- **Won't:** custom font upload, font size, syncing across devices, changing the interface's own font, a font choice for alphabetic languages.

**Acceptance**
- After choosing Handwriting, a `ja`→`id` word renders its term and reading in the Handwriting style and its meaning in the app font, on the deck page, in the word modal and in a study session.
- After choosing Handwriting, an `id`→`en` word renders entirely in the app font.
- After a reload the choice still applies; in a fresh browser System default is used.
- Buttons, labels and navigation keep their current font.

## FR-31 Paged lists (M)

Extends FR-2, FR-5 and FR-8. A Learner with hundreds of decks or hard words waits for the whole list before seeing anything.

- The library (My decks), Discover, a deck's words and Hard words each load **15 items at a time**, in their current order.
- Every list ends with a "Load more" button that loads the next 15.
- On a phone (a screen 640 px wide or less) the next 15 also load by themselves when the Learner scrolls near the end. On a wider screen nothing loads until the button is used, so the page footer stays reachable.
- Loading a page never reorders or repeats an item already shown, even if a deck or word is added or deleted meanwhile.
- A search or filter change (Discover title, language, sort; deck word search; Hard words drill) starts again from the first page.
- Typing in a search box (My decks, Discover title, a deck's word search, Hard words) sends the search only after the Learner has stopped typing for **500 ms**. The box shows each keystroke at once, and the list on screen stays as it is until the search is sent. Pressing Enter, clearing the box, or using "Clear search" sends it immediately.
- Hard words has a search box that finds hard words by term or meaning. It works together with the drill filter, and a new search starts again from the first page.
- Counts that describe the whole collection (the library's "N decks", the dashboard and its backlog hint) cover every deck, not only the loaded ones.
- In library select mode, "select all" selects only the decks loaded so far.
- **Won't:** page numbers, jumping to the end, changing the sort orders, a delay for the language, sort and drill filters (they apply immediately), searching Hard words by deck name.

**Changed by FR-41:** in the library, snoozed decks come after the others in every sort order.

**Acceptance**
- With 40 decks, the library first shows 15; using "Load more" shows 30, then 40. On a phone, scrolling to the end does the same without the button. No deck appears twice.
- On a screen wider than 640 px, scrolling to the end of a list loads nothing; the "Load more" button does.
- The same holds for Discover (40 public decks), a deck with 40 words, and 40 hard words.
- Hard words shows its first 15 without waiting for the rest.
- Changing the Discover language filter resets the list to its first 15 matches.
- The dashboard's backlog hint still names a deck that isn't among the loaded 15.
- In select mode with 40 decks and 15 loaded, "select all" selects 15.
- On My decks, Discover, a deck's words and Hard words, typing "spa" with 100 ms between keystrokes sends one search for "spa" about 500 ms after the last key, not one per letter. A search changed again within 500 ms sends only the final text.
- Pressing Enter, or clearing the box, sends the search without waiting 500 ms.
- With 40 hard words, 3 of which contain "spa" in the term or meaning, searching "spa" shows exactly those 3.
- On Hard words, searching "spa" while a drill filter is set lists only that drill's hard words that match.

## FR-32 Screens fit the phone width (M)

Extends FR-2, FR-6, FR-19 and FR-31. A long term, example, note or drill label makes a screen wider than a phone. The header and text are cut off, and the page scrolls sideways (word page) or its content runs past the edge and can't be reached (dashboard).

- On every screen, content wraps inside the screen width, at every width. The page never scrolls horizontally, and nothing is clipped at the edge.
- This includes the word page and the word modal (term with its reading, meaning, example, notes, and each drill's section, also one that shows "Not studied yet"), and the dashboard (the Today counts, and each deck's drill label in the Today and My decks lists).
- The header stays fully visible and inside the screen.
- This holds in the browsers Learners use on phones: Safari and Chrome on iPhone (both WebKit) as well as Chrome on Android. A fix checked only in Chrome is not done: the word page still overflowed on an iPhone after FR-32 shipped, because a long term shown with its reading does not wrap there.
- **Won't:** truncating content with "…", hiding it, or scrolling a row sideways as a workaround.

**Acceptance**
- At the phone breakpoint (640 px, FR-31) and at every narrower width down to 320 px, and also just above it at 641 px, a word whose term is 30 characters with a reading, and whose example and notes are 300 characters each, shows all of its text and the whole header. The page has no horizontal scroll. This holds on the word page, in the deck page's modal, and in a drill that has no card yet.
- The same checks pass in WebKit (the engine of every iPhone browser) as well as Chromium.
- At 390 px in WebKit, the word page of the term "〜てもかまわない・〜てもかまいません" with the same text as its reading, and a 300-character example mixing Japanese and Indonesian, wraps the term over several lines, keeps the reading above it, and has a page width of exactly 390 px.
- At the same widths, the dashboard of a Learner with a deck whose drill label reads "Pinyin → Hanzi 1 · Meaning → Hanzi 2 · Hanzi → Meaning 1" shows all four Today counts (due, new, hard, overdue) and each full label. The page has no horizontal scroll.

## FR-33 Link previews when sharing (S)

Extends FR-23. A Voca link pasted into X, WhatsApp, Slack, Telegram or iMessage shows as a bare URL. A card with the name, a one-line pitch and an image makes the link recognisable and more likely to be opened.

- A link to the landing page (`/`) shows a card titled "Voca · Remember every word", with the same one-line description as the page's own, and a preview image.
- On X the card is a large image card, not a small thumbnail.
- The image is 1200×630 px. It shows the Voca logo with its lowercase "voca" wordmark and the line "Remember every word." on the app's dark background (`#1c1917`), with small flashcards and dots scattered around the edges, and its text stays legible at the small size a chat app shows it.
- A link to any other page (sign-in, Dashboard, a deck) shows the same card. The card never shows private content such as a deck's title or words.
- **Won't:** a card per public deck or per word, per-language cards, a card that changes with the Learner, or a Facebook app (`fb:app_id`).

**Acceptance**
- The HTML served for `/`, `/login` and a deck URL, fetched without running JavaScript, has `og:title`, `og:description`, `og:image`, `og:url`, `og:type`, `twitter:card` ("summary_large_image") and `twitter:image`.
- `og:image` and `twitter:image` are absolute `https://` URLs. Opening one without signing in returns a 1200×630 PNG under 300 KB.
- Pasting the landing URL into a new X post shows the image as a large card (X shows no title or description).
- Pasting the landing URL into the Facebook Sharing Debugger shows the title, description and image. The only warning allowed is the missing `fb:app_id`.

## FR-34 Word font changes CJK characters only, "Kana", and long prompts (S)

Extends FR-30, FR-16 and FR-17. The word font changes every character of a Japanese or Chinese field, so the Latin letters and digits in an example such as 「Tシャツを3枚買った」 take the Handwriting face and read poorly. The Learner chose the font for kanji and kana, not for the Latin text around them. Separately, the Japanese reading is labelled "Hiragana", which Japanese learners don't use as a field name; "Kana" is the common word. And in a study session a long word or meaning is drawn as large as a short one, so on a phone it pushes the answers and the Next button below the screen.

- The chosen style applies character by character, only to kanji, hiragana, katakana, hanzi, hangul and CJK punctuation (。、「」).
- Latin letters, including pinyin and jyutping with tone marks, digits, Latin punctuation and spaces keep the app font, even inside a Japanese or Chinese field.
- A CJK character in any field of a word takes the style, including a meaning or note written in another language (`Polite form: 買います`). It uses the face for the deck's term language.
- The surfaces are those of FR-30: the deck page, the word modal, the word page, study sessions and flashcards.
- The settings row "Word font" says what it changes. Help: "Changes only kanji, kana, hanzi and hangul in your words. Latin letters (including pinyin), numbers and punctuation keep the app font." The preview becomes `勉強 · Tシャツを3枚 · belajar`.
- In a Japanese deck, the reading's label is **Kana** instead of **Hiragana** wherever it appears: the word form, word list, word modal, word page, flashcard back and Hard words. The reading drills read **Word → Kana** and **Kana → Word** everywhere a drill is named. The reading is still written in hiragana (FR-16), and the CSV still accepts `reading` and the `hiragana` alias.
- In a study session, the prompt's size follows its length (characters as typed, spaces included), and it wraps rather than being cut off:
  - 1–6 characters: as today (52 px on a phone, up to 80 px on desktop).
  - 7–14 characters: 36 px on a phone, 48 px on desktop.
  - 15 or more: 24 px on a phone, 32 px on desktop.
- On a phone (narrower than 640 px), once a question is answered, the result bar with Next is pinned to the bottom of the screen, above the browser's safe area, and never covers the last option. On wider screens it stays below the answers, as today.
- **Won't:** a style for Arabic, Hebrew, Thai, Cyrillic or other scripts (they keep the app font), a style for pinyin, a font change for form inputs, new styles, prompt sizing for flashcards.

**Acceptance**
- After choosing Handwriting, a `ja` word whose example is `セールでTシャツを3枚買った。` renders the kana and kanji of the example in the Handwriting face and `T` and `3` in the app font, on the deck page, in the word modal, on the word page, in a study session and on a flashcard.
- After choosing Handwriting, a `ja`→`en` word whose notes are `Polite form: 買います` renders `買います` in the Handwriting face and `Polite form:` in the app font.
- After choosing Handwriting, a `zh-Hans` word 学习 with the reading `xuéxí` renders 学习 in the Handwriting face and `xuéxí` in the app font.
- After choosing Handwriting, an `id`→`en` word renders entirely in the app font.
- The settings row "Word font" shows the help text above, word for word, and the preview `勉強 · Tシャツを3枚 · belajar`.
- A Japanese deck shows "Word → Kana" and "Kana → Word" in the drill picker, as the question label and on the word page, and "Kana" as the reading label in the word form and word modal. No screen of a Japanese deck shows the word "Hiragana" as a label.
- A Chinese deck still shows "Hanzi → Pinyin" and "Pinyin"; a deck in another language still shows "Reading".
- In a study session, the prompt `食べる` is drawn at today's size, `お疲れ様でした` at 36 px on a phone and 48 px on desktop, and `to be absent-minded, to be careless` at 24 px on a phone and 32 px on desktop.
- At 390 × 664 (an iPhone 14 in Safari, toolbars shown), a question whose prompt is `to be absent-minded, to be careless` shows the prompt and all four options without scrolling.
- At 390 × 664, after answering a question whose prompt is 60 characters long, the Next button is on screen without scrolling, and tapping it moves to the next question.

## FR-35 Match CSV columns (S)

Extends FR-4 and FR-29, and replaces FR-25. Learners already keep vocabulary in spreadsheets with their own column names (`kosakata, arti, cara baca`). Renaming headers to Voca's before every import is tedious, and guessing names automatically would be unreliable. Instead, after picking files, the Learner tells Voca which of their columns is which field.

- Once a file is picked in Import CSV, the modal reads its first row as the header and adds a "Match columns" field: every column in file order, its name (or "Column N (no name)" when blank), and a dropdown: **Not imported**, **Term**, **Meaning**, **Reading**, **Example**, **Notes**.
- Only Term and Meaning are required. A column left on Not imported is ignored: its values are neither stored nor validated.
- No file sends two columns to one field. In Import CSV, choosing a field that another column has moves it there, and the other column goes back to Not imported.
- A column named `term`, `meaning`, `reading`, `example` or `notes`, or `hiragana`, `pinyin` or `jyutping` for Reading (ignoring case and surrounding spaces), starts matched to its field; if two columns want the same field, the first one gets it. Every other column starts on Not imported.
- Import stays disabled until Term and Meaning each have a column. Under the table, while true: "Choose a column for Term." · "Choose a column for Meaning."
- A file that can't be read (not UTF-8, or empty) shows "Can't read this file's header. Save it as CSV UTF-8 with a header row, then choose it again." before importing, and Import stays disabled.
- Row errors after importing name the field followed by the Learner's column: "Row 14, Meaning (arti): is required". Everything else about the import is unchanged (FR-4: synchronous, all-or-nothing, duplicates skipped, limits).
- In Import decks, "Match columns" sits between the files and the languages. It lists each distinct column name across all picked files once (ignoring case and surrounding spaces), with how many files have it ("50 files"), most common first; blank header cells share one "(no name)" row. A name is matched once for the whole batch, wherever it sits in each file. So identical headers, the same names in a different order, and completely different names all work in one batch, at one row per distinct name.
- In Import decks, different names may share a field (`kosakata` in some files and `word` in others, both on Term), as long as no single file has both.
- In Import decks, the rules are checked per file, and Import stays disabled until every file passes. Each problem gets one line naming its files, the first 3 then "and N more", in this order: "Meaning is chosen for 2 columns in 1 file: Bab 7.csv. Pick one." · "3 files have no column for Term: …" · "3 files have no column for Meaning: Bab 4.csv, Bab 5.csv, Bab 6.csv." A file that can't be read is listed with the error above and a Remove button.
- Import decks still runs in the background: on Import the modal closes and the batch shows in the Imports panel with its progress and per-file results, unchanged (FR-29).
- The "Download template" link is removed. The file picker's hint reads "CSV with a header row · UTF-8 · up to 5 MB" ("· 5 MB each" in Import decks).
- Matches aren't remembered: choosing other files, or reopening the modal, starts again from the headers.
- **Won't:** two columns of one file on one field, one column name meaning different fields in different files of one batch, remembering matches between imports, typing column names instead of reading the files, files without a header row, choosing which row is the header, merging or splitting columns, a template download.

**Acceptance**
- Picking a file with header `kosakata,arti,cara baca` lists 3 columns in that order, each on Not imported, shows "Choose a column for Term." and "Choose a column for Meaning.", and Import is disabled.
- After choosing kosakata → Term and arti → Meaning, with cara baca left on Not imported, Import is enabled; importing adds words with term and meaning from those columns and no reading.
- A file with header `Term, MEANING ,pinyin` starts matched to Term, Meaning, Reading, and Import is enabled without changes.
- Any column can be matched to Reading, whatever its name: `cara baca` or `furigana` matched to Reading imports its values as the reading. A file with no Reading column imports with empty readings.
- A column on Not imported is not stored, and a value in it longer than any field limit causes no error.
- With kosakata on Meaning, choosing Meaning for arti moves it: kosakata goes back to Not imported.
- A blank header cell is listed as "Column N (no name)" and can be matched like any other column.
- A non-UTF-8 file shows the can't-read message, lists no columns, and Import is disabled.
- A row error after importing names the field and the column, e.g. "Row 14, Meaning (arti): is required", and nothing is imported.
- In Import decks, 50 files with headers `kosakata,arti,cara baca` or `cara baca,kosakata,arti` list 3 rows, each "50 files"; matching them once imports all 50 decks with the words in the right fields.
- In Import decks, 30 files with `kosakata,arti` and 20 with `word,translation,notes` list 5 rows; with kosakata and word on Term and arti and translation on Meaning, Import is enabled and all 50 decks import correctly.
- In Import decks, if one file has both `arti` and `terjemahan` and both are on Meaning, "Meaning is chosen for 2 columns in 1 file: <name>. Pick one." shows and Import is disabled.
- In Import decks, when 3 files have no column on Meaning, a line names them and Import is disabled.
- In Import decks, an unreadable file is listed with Remove; Import stays disabled until it is removed.
- In Import decks, after Import the modal closes and the batch's progress shows in the Imports panel, as in FR-29.
- Neither import modal shows "Download template".
- Choosing other files, or closing and reopening the modal, discards earlier matches.

## FR-36 Daily new cards: a target, not a limit (S)

Extends FR-1, FR-7 and FR-17. The setting "New words per day" counts cards, one per word per drill, so a Learner who sets 30 and studies 4 drills meets far fewer than 30 new words and can't tell why. And once the number is used up, no session brings in anything new, even when the Learner wants to keep going. The setting should name what it counts and only track it.

- The setting is renamed **New cards per day**. A card is one word in one drill. Help: "A daily target. Reaching it doesn't stop new cards." An info icon after the label opens a tooltip: "A card is one word in one drill." It opens on hover or keyboard focus, and on tap on a phone; it closes on mouse out, blur, Escape or a tap elsewhere. Range (0 to 200) and saved values are unchanged.
- A card counts toward the day's target on its first review. This is what is counted today; only the name changes.
- The target never limits a session. A session takes the due cards first, then fills the rest with new cards up to the session size, as long as the deck has new cards, below, at or past the target.
- **Study setup** shows one line under the drill choices: "New cards today: 12 of 30". At or past the target it reads "New cards today: 30 of 30 · target reached" ("34 of 30" past it). It is information only.
- Each drill's "N new" in setup counts the deck's new cards in that drill (words with no card in it), whatever the target.
- **Dashboard and notification panel:** same look. Their "new" figure counts the new cards still available, whatever the target, so it matches setup. The headline says "new cards" instead of "new words": "You have 32 cards to review and 10 new cards waiting."
- New cards studied from a snoozed deck count toward the target (FR-20). Hard words sessions hold no new cards and are unchanged.
- **Won't:** any limit on new cards other than the session size, counting words instead of cards, a target per deck or per drill, slowing new cards down when reviews pile up.

**Acceptance**
- The Settings row reads "New cards per day" with the help text above, word for word, its info icon shows the card tooltip above, word for word, and a saved 30 still shows 30.
- After first reviews of 12 cards today, setup shows "New cards today: 12 of 30".
- With the target at 30, 30 new cards already today, nothing due and a deck with new cards left, a size-20 session holds 20 new cards; afterwards setup shows "New cards today: 50 of 30 · target reached".
- With 5 cards due and 30 new cards already today, a size-20 session holds the 5 due cards and 15 new cards.
- A session is short only when the deck runs out of due and new cards, never because of the target; its notice is unchanged.
- Each drill's "N new" in setup equals the deck's words with no card in that drill, also past the target.
- With 30 new cards already today and 40 new cards left in the Learner's decks, the dashboard's "new" figure shows 40 and its headline says "40 new cards waiting".
- New cards studied from a snoozed deck count toward "New cards today".

## FR-37 Delete account (S)

**Changed by FR-42:** deleting unlinks the SSO account, which stays, and the confirmation's list changes.

Extends FR-2, FR-5 and FR-10. A Learner who wants to leave Voca has no way to do it: their name, email and photo stay stored, and their public decks keep showing their name in Community. A Learner can delete their own account. What identifies them is removed, and what other Learners hold stays theirs.

- Settings ends with a **Danger zone** card holding one row: "Delete account", help "Deletes your decks and signs you out everywhere. This can't be undone.", and a danger button "Delete account".
- The button opens a confirmation, "Delete your account?", subtitle "This can't be undone." It lists what happens: "Your decks and their words are deleted, including the ones you published to Community.", "Copies other learners forked from your decks stay theirs.", "Your name, email and photo are removed from Voca.", "You’re signed out on every device.", "Signing in with this Google account again starts a new, empty account." It then asks the Learner to type their email. "Delete account" stays disabled until the typed text matches the account's email, ignoring spaces around it and letter case. "Keep account", ✕, Escape or a click outside closes it and changes nothing.
- Deleting is immediate and permanent. There is no grace period and no restore.
- Every deck the Learner owns is deleted as a single deck delete does (FR-2): it leaves the library and Community, public decks included.
- The account's name, email, photo and Google link are erased. Study history (review logs) is kept, tied to nothing that identifies the Learner.
- Every token of the account is revoked at once: this tab, other tabs and other devices are signed out, and a still-valid access token is refused.
- This tab lands on the sign-in page with "Your account has been deleted." The notice is gone after a reload.
- Signing in again with the same Google account creates a new, empty account with default settings, as a first sign-in does.
- Forks other Learners made of the deleted Learner's decks keep their words and progress. Their "Forked from" line behaves as it does for any deleted deck.
- If the delete fails, the modal stays open with "Couldn't delete your account. Nothing was deleted. Try again." and the account is unchanged.
- **Won't:** a grace period or undo, an export before deleting (the CSV export idea stays separate), deleting someone else's account, an admin delete screen, keeping public decks alive under a "Deleted learner" name.

**Acceptance**
- Settings shows the Danger zone card with the label, help and button above, word for word.
- In the confirmation, "Delete account" is disabled with nothing typed and with a partial email, and enabled for the exact email, the email in other letter case, and the email with spaces around it.
- Closing the confirmation any of the four ways leaves the account, its decks and its sign-in unchanged.
- After confirming, the browser shows the sign-in page with "Your account has been deleted."; after a reload the notice is gone.
- After the delete, the account's access token and refresh token both get 401, including an access token issued less than 15 minutes earlier.
- After the delete, none of the account's decks appears in Community or opens by its slug, and a deck another Learner forked from one of them still opens with all its words and progress.
- After the delete, the stored account holds no name, email, photo URL or Google ID, and no API response returns them.
- Signing in again with the same Google account returns a Learner with a new slug, no decks and default settings.
- When the delete fails, the modal shows the failure message, and the account still signs in and owns all its decks.

## FR-38 Close modals by clicking outside (S)

Extends FR-2 and FR-37. Most modals close only with ✕ or Esc, so a Learner who clicks the dimmed page to leave finds the modal still open. Every modal closes the way people expect, and a form never loses what was typed to a stray click.

- A click or tap on the dimmed area outside any modal closes it, as ✕ does: word details, add words, add/edit word, delete word, Import CSV, new/edit deck, delete deck, delete decks, Import decks, snooze and delete account.
- A press that starts inside the modal and ends outside it (selecting text in a field and releasing past its edge) does not close it.
- While a modal is saving, it can't be closed by an outside click, ✕ or Esc, as today.
- A form modal with unsaved changes asks **"Discard changes?"**, subtitle "What you've entered here will be lost.", with **Keep editing** and **Discard**, before an outside click, ✕ or Esc closes it. The forms are add words, add/edit word, new/edit deck, Import CSV and Import decks. **Cancel** closes without asking.
- Unsaved changes means: any field differs from when the modal opened; in Add words, any word has text; in Import CSV, a file is chosen and not yet imported; in Import decks, a file is chosen or a language is typed. A form changed back to how it opened closes at once. Import CSV showing its result ("Done") closes at once.
- Keep editing, ✕, Esc or a click outside the prompt closes only the prompt; the form keeps its text, open word and scroll. Discard closes both and saves nothing.
- Closing a modal changes no data, and the page underneath keeps its scroll position.
- **Won't:** swipe-down to close on phones, saving a draft to restore later, a close animation.

**Acceptance**
- Each of the 11 modals, unchanged or not a form, closes on a click outside it, and no data changes.
- A click inside a modal (title, body, footer, the space between fields) never closes it, and neither does a press inside a field released outside the modal.
- While a modal is saving, a click outside leaves it open and the save completes.
- In each of the 5 form modals with unsaved changes, an outside click, ✕ and Esc each open "Discard changes?" and leave the form open; Cancel closes it without the prompt.
- In the prompt, Keep editing, ✕, Esc and a click outside return to the form with every typed value intact; Discard closes both and nothing is saved.
- A form edited and then changed back to its opening values closes on an outside click without the prompt.
- After the word details modal closes from an outside click, the deck page is at the same scroll position.

## FR-39 Session size counts cards (S)

Extends FR-11, FR-13 and FR-17. Setup counts new cards per drill, but a session counts words and asks each word in only one direction. So a Learner who picks two drills on a deck with 10 new words sees "10 new" under each drill, asks for 20, and gets 10. The size should count cards, the unit setup already shows, and a word may come once in each selected direction.

- Session size (7, 10, 15 or 20) counts **cards**: one word in one drill. The choices and the remembered default are unchanged.
- A session holds a card at most once. A word can come once in each selected drill, and never twice in the same drill except as a retry after a wrong answer (FR-13).
- Selection is otherwise unchanged: due cards first, most overdue first, and a word due in several selected drills brings each of those cards; new cards fill the rest round-robin across the drills, up to the size (FR-36).
- The cards are shuffled together, so a word's two directions can come in any order, even one right after the other. Each first attempt counts toward scheduling.
- The "This session" panel reads "N / 20 cards cleared". The short-session notice reads "Only 12 of the 20 cards you asked for were available today."
- After the session, the list is titled **Cards in this session** and has one row per card, in the order first asked. Each row shows its direction under the meaning, and "Mark hard" marks the word in that row's drill only (FR-8). The heading no longer lists the drills.
- Hard words sessions follow the same rules.
- **Won't:** keeping a word to one direction per session, spacing a word's directions apart, a setting to choose between the two.

**Changed by FR-40:** new cards are drawn at random from the deck instead of round-robin from its first words.

**Acceptance**
- A deck with 10 words and no cards, 2 drills selected: a size-20 session holds 20 cards, each word once in each drill.
- No session asks the same word in the same drill twice, except as a retry after a wrong answer.
- A word due in both selected drills brings both cards, ahead of any new card.
- A deck with 6 words and no cards, 2 drills selected: a size-20 session holds 12 cards and shows "Only 12 of the 20 cards you asked for were available today."
- During a size-20 session the panel reads "N / 20 cards cleared", with N counting cards answered correctly.
- After a session that asked 食べる in Word → Meaning and Meaning → Word, "Cards in this session" lists 食べる twice, each row with its direction; marking one hard leaves the other unmarked.

## FR-40 New cards are picked at random (S)

Extends FR-39 and FR-36. New cards fill a session by taking, for each selected drill, the first words of the deck that have no card yet, so every drill takes the same words: a size-10 session in 2 drills is the deck's first 5 words, each asked in both directions, and the session feels like the same few words again and again. New cards should be drawn at random from the whole deck, as they were before.

- Due cards come first, most overdue first, as today (FR-39).
- The rest of the session is filled with new cards drawn at random from all of the deck's new cards in the selected drills (a card is one word in one drill), different every session. The deck's word order plays no part.
- A word can still come once in each selected drill, when the draw happens to pick it more than once; nothing forces or prevents it.
- The session's questions stay in random order. Nothing keeps a word's directions apart: they can come one right after the other.
- Hard words sessions hold no new cards and are unchanged.
- Nothing on screen changes.
- **Won't:** spacing a word's directions apart, any fixed pattern in the order, keeping the drills balanced within a session, a setting for any of this.

**Acceptance**
- A deck with 100 words and no cards, 2 drills selected, size 20: the session's cards are not always the deck's first 10 words in both drills; two sessions started from the same state can hold different cards.
- On that deck, a new card can come from any word of the deck, including its last word.
- A session never holds the same card twice, except as a retry after a wrong answer (FR-13).
- With 5 cards due and new cards left, a size-20 session still holds the 5 due cards and 15 new cards.
- A deck with 10 words and no cards, 2 drills selected: a size-20 session still holds all 20 cards.

## FR-41 Backlog hint illustration and snoozed decks last (C)

Extends FR-19, FR-20 and FR-31. On a large screen the backlog hint is a short column of text in a full-width box, so most of the box is empty. In the library and in the dashboard's My decks, a snoozed deck with a big backlog sits at the top and pushes down the decks the Learner is actually studying.

**FR-19 Backlog hint**
- On screens 1024 px wide and wider, the hint shows an illustration in the space to the right of its text.
- The illustration is a large one-tone silhouette of the Voca mark (its two cards and the "v", without the "voca" name), cropped by the box's right and bottom edges. Three outlined blank cards, one tinted blank card and four dots lead toward it, fading in from the text side.
- It uses only the hint's own navy at low opacity: no lime, no other colour, no text and no motion.
- It is one fixed picture, anchored to the box's bottom-right corner and scaled to the box's height. Its pieces never move relative to each other, so nothing in it overlaps at any width, and it never covers the hint's text.
- It is decoration only: screen readers skip it, and it can't be clicked or focused.
- On those screens the hint box is at least 128 px tall, so a one-deck hint gets the same illustration.
- Narrower than 1024 px, the hint is as before: no illustration and no minimum height.
- The hint's copy, links and rules are unchanged.

**FR-19 / FR-20 / FR-31 Deck order**
- The library (My decks page) and the dashboard's My decks list every deck that isn't snoozed first, then the snoozed ones. Within each group, the list's sort applies as before: the library's chosen sort (Recent, A–Z, Most words, Most due), and the dashboard's own order.
- This holds with a search or language filter, and across "Load more" pages: no snoozed deck appears before an unsnoozed one.
- A timed snooze whose end has passed (FR-20) counts as not snoozed.
- A deck that is snoozed or unsnoozed moves to its group the next time the list loads.
- Deck cards look as before.
- **Won't:** a "Snoozed" section heading, a setting to turn the order off, animating the illustration.

**Acceptance**
- At 1280 px and at 1024 px, a dashboard with a backlog hint shows the illustration to the right of the text, and no part of it overlaps the text.
- At 1023 px, 640 px and 390 px, the hint has no illustration.
- The illustration has `aria-hidden="true"` and contains no link, button or focusable element.
- At 1280 px, a one-deck hint box is at least 128 px tall.
- Library with decks A (300 due, snoozed), B (100 due) and C (5 due): sorted by Most due, the order is B, C, A. Sorted A–Z, A comes last.
- With 20 unsnoozed and 5 snoozed decks, the first 15 shown are all unsnoozed, and the snoozed decks appear only after the last unsnoozed deck.
- Searching for a title that matches one snoozed and one unsnoozed deck lists the unsnoozed one first.
- On the dashboard, with the same decks A, B and C, My decks lists B, C, A. With 20 unsnoozed and 5 snoozed decks, the snoozed decks appear only after the last unsnoozed deck, across "Load more".
- After unsnoozing A and reloading, A is first under Most due.
- A deck whose timed snooze ended yesterday sorts with the unsnoozed decks.

## FR-42 Sign in with the platform's single sign-on (M)

Extends FR-5, FR-10, FR-22 and FR-37. Voca runs its own Google sign-in and keeps its own record of each Learner's name, email and photo. The platform now has one sign-in for every app (the SSO, `sso.arvinpaundra.xyz`). Learners should sign in there, once for every app, and the SSO should own who they are: Voca knows an account by the ID the SSO gives it and only shows the profile it gets from there. Decks, words, settings and study sessions work as before.

**Needs first:** the SSO lets a registered app ask, server to server, for the current name, email and photo of accounts that have signed in to that app, several at once. The SSO doesn't offer this today, so it is a requirement on the SSO and its SDK, built and released before this one.

**FR-10 Sign-in**
- Voca signs people in only through the SSO. Signing in with Google directly from Voca is gone; the SSO offers Google and email with a password.
- The sign-in page keeps its layout. Its title is "Welcome", its text "You sign in on our single sign-on page, with one account for every app. New here? Create your account there." Its one button, "Continue", opens the SSO and reads "Redirecting…", disabled, until the browser leaves. If the SSO can't be opened, the page shows "Could not start sign-in. Please try again." and the button works again.
- A person already signed in at the SSO who presses "Continue" returns to Voca signed in, with no form.
- On return, Voca shows "Signing you in…", then the Dashboard. Any failure, a cancelled sign-in included, shows "Sign-in failed", "Could not complete sign-in. Please try again." and "Try again", which opens the sign-in page.
- The first sign-in creates the Learner with default settings and the browser's timezone, as today.
- Voca's own session rules are unchanged: a 15-minute access token, a 30-day refresh token rotated on every use, theft detection, no cookies, and a reload that keeps the Learner signed in (FR-24).

**FR-10 Sign-out**
- "Sign out" in Voca also ends the sign-in at the SSO, which signs the Learner out of every app used in that browser. Voca asks for no confirmation, and the browser ends on the SSO's own "You're signed out" page.
- If the SSO can't be reached, the Learner is still signed out of Voca and lands on the sign-in page.
- When the Learner signs out at the SSO or from another app, Voca's session from that sign-in ends too, at the latest when its access token expires (15 minutes). Sessions from sign-ins in other browsers go on.

**Name, email and photo**
- They belong to the SSO account. Voca asks the SSO for them when it needs to show them, never stores them in its database, and never lets the Learner change them. A change at the SSO shows in Voca within 5 minutes.
- The Learner's own name, email and photo show where they do today: the sidebar, the phone's top bar, the Dashboard's greeting and Settings.
- Community (FR-5) shows each deck's author, name and photo, as today. An author's email is never shown or returned to anyone else.
- In Settings, the line under the name reads "<email> · Signed in with single sign-on", with "Signing out also signs you out of the other apps in this browser." below it.
- "Sign out" in the Profile card is a red outlined button: red text and border on white, with a light red background on hover. The filled red button stays for "Delete account" only. "Manage account" keeps the neutral outline.
- Profile card layout: wider than 640 px, the photo, the text and the two buttons sit in one row, with the buttons at the right edge. At 640 px and narrower they stack: the photo beside the name, with the email and "Signed in with single sign-on" each on its own line and no "·"; then the signing-out sentence across the card; then "Manage account" and "Sign out" side by side, equally wide, filling the card. A long name or email wraps inside the card.
- Changing the name, email or photo happens on the SSO's own page, never in Voca. The Profile card has a "Manage account" button next to "Sign out"; it opens the SSO's account page in the same tab. It is there even when the SSO can't be reached. What can be changed there is up to the SSO: today that page only shows the account, and editing is coming.
- When the SSO can't be reached, or no longer knows the account, everything else in Voca still works:
  - The sidebar shows "Your account" with no email line, the greeting has no name ("Good evening"), and Settings shows "Your account" and "Signed in with single sign-on".
  - A Community deck's author reads "Unknown author". The deck can still be previewed and forked.
  - A photo that is missing shows the first letter of the name shown, as today.
  - In the Danger zone, "Delete account" is disabled and its help reads "Can’t delete your account right now. Try again in a few minutes."

**FR-37 Delete account**
- Deleting removes the Learner's Voca account and unlinks it from the SSO account, which stays, as does its sign-in there.
- The confirmation works as before, the typed email included. Its list reads: "Your decks and their words are deleted, including the ones you published to Community.", "Copies other learners forked from your decks stay theirs.", "You’re signed out of Voca on every device.", "Your single sign-on account stays as it is.", "Signing in again starts a new, empty account."

**Existing accounts**
- The owner moves existing accounts with a one-time script. Each person first creates their SSO account with the email they use in Voca. The script then links every Voca account to the SSO account with the same confirmed email, ignoring letter case.
- A linked account keeps its decks, words, study history, settings and published decks, and its stored name, email, photo and Google ID are erased. Until its owner first signs in through the SSO, its Community decks read "Unknown author".
- The script first runs as a preview that changes nothing. Both runs list which accounts are linked and which aren't, with the reason: no SSO account, or an email that isn't confirmed.
- An account that isn't linked stays untouched, and the script can be run again for it later. If that person has meanwhile signed in and got a new Voca account, the old one replaces it when the new one has no decks; otherwise the script lists it as "already has decks" and changes nothing.
- The release that brings this signs every Learner out of Voca once.

**FR-22 Release**
- The release checklist gains the one-time steps the owner does: register Voca at the SSO with its name, logo, return addresses (production and local) and sign-out notice address, and store the SSO's credentials as GitHub secrets. It then runs the account script, preview first. After the release works, delete the old Google OAuth client and its secrets.

- **Won't:** a sign-in form inside Voca, signing people in without pressing "Continue", editing the name, email or photo from Voca, matching existing accounts by email when someone signs in (only the owner's script does), deleting the SSO account from Voca, reacting when a Learner removes Voca from their SSO account (the SSO doesn't offer that yet).

**Acceptance**
- The sign-in page shows the title, text and button above, word for word, and nothing mentions Google.
- "Continue" opens the SSO; after signing in there, the browser is on the Dashboard.
- Pressing "Continue" while signed in at the SSO opens the Dashboard with no form.
- When the SSO can't be reached, "Continue" shows "Could not start sign-in. Please try again." and can be pressed again.
- Returning with a cancelled, expired, already used or tampered sign-in shows "Sign-in failed" and its message, and no one is signed in.
- A first sign-in returns a Learner with a new slug, no decks and default settings. Signing in again with the same SSO account returns the same slug, also after its email at the SSO changed.
- With the SSO unreachable, "Sign out" still signs out of Voca and lands on the sign-in page.
- After a genuine sign-out notice from the SSO, the refresh token from that sign-in gets 401 and one from another browser still works. A forged or repeated notice ends no session.
- After a sign-in, the sidebar, the Dashboard's greeting and Settings show the SSO account's name, email and photo as they do today, also after a reload. Settings shows the two lines above, word for word.
- At 390 px and 320 px, the Profile card's two buttons are on one line, equally wide, with their outer edges on the card's content edges, and nothing overflows the card, also with a 60-character email.
- "Manage account" in Settings opens the SSO's account page in the same tab. Voca has no field to change the name, email or photo.
- The delete confirmation shows the list above, word for word, and still asks for the Learner's email.
- "Sign out" removes both tokens and ends on the SSO's "You're signed out" page. Opening Voca then shows its sign-in page, and "Continue" the SSO's sign-in form.
- After a sign-in, Voca's database holds the SSO's ID and no name, email, photo URL or Google ID; no API response to another Learner holds an email.
- A published deck shows its author's current name and photo in the Community list and in its preview. Five minutes after the name changed at the SSO, both show the new name, without the author signing in again.
- With the SSO unreachable, a signed-in Learner can still open the Dashboard, study, and browse, preview and fork Community decks; the sidebar, greeting, Settings, authors and Danger zone show the texts above, word for word.
- After a delete, the stored account holds no SSO ID, the SSO account still signs in to its other apps, and signing in to Voca again returns a Learner with a new slug, no decks and default settings.
- The script's preview changes nothing and lists the same accounts the real run links.
- After the script, a Learner whose SSO email is confirmed and matches in other letter case signs in to their old account: same slug, decks, progress and settings. An unconfirmed match and an account with no match are listed and unchanged.
- Running the script twice changes nothing the second time. Run again after a late sign-up, it links that account, replacing a new account with no decks and leaving one with decks alone.
- An access or refresh token from before the release gets 401 after it.

## Extra ideas (not in your list)

| Idea | Priority | Why |
|------|----------|-----|
| FSRS instead of SM-2 | **M** (adopted) | Needs 20–30% fewer reviews for the same retention, and is the current state of the art |
| Daily new-word limit | **M** (adopted) | Without it, a 2,000-word import floods the review queue |
| "Confused with" metric | **M** (adopted) | Free byproduct of storing which option was picked; very useful for learners |
| Leech suggestion → Hard Words | **M** (adopted) | Fills FR-8 automatically instead of relying only on manual marking |
| CSV export | S | Lets users own their data; about 20 lines of code |
| Text-to-speech via the browser `speechSynthesis` API | C | Built into browsers, no dependency, supports ja and zh. Pronunciation helps with readings |
| Reverse direction (meaning → term) | C | Doubles practice value. Each word needs a second card, so it is deferred |
| Typed-answer mode | W | Needs fuzzy grading per script; too much for the MVP |
| Personal FSRS parameter optimization | W | Needs about 1,000+ reviews per user. Revisit after launch |
| Offline / PWA | W | YAGNI |

## Non-functional summary

Full details are in [03](03-architecture.md) and [12](12-deployment.md).

| NFR | Target |
|-----|--------|
| Scale | Thousands of users on a single small VM. Budget: 1 API pod at 256 MiB, p95 < 100 ms for study endpoints, Postgres shared with other workloads |
| Language | Bun + TypeScript (strict). Effect on the backend; Effect Schema and HttpApiClient on the frontend |
| Architecture | DDD with a ubiquitous language, layered per bounded context, functional core with monadic Effect pipelines, no exceptions in domain logic |
| Auth | Bearer tokens only (JWT HS256 access token + opaque refresh token) |
| Import | Up to 5 MB CSV, synchronous, atomic |
| Testing | Integration tests against real Postgres for scheduling, sessions, analytics, and timezone correctness |
| Principles | YAGNI, KISS, clean code, minimal dependencies (budget in [03](03-architecture.md)) |
