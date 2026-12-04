# Publishing and discovery QA corpus

This corpus uses original synthetic manuscripts, generated illustrations, and fictional writers and discussions. It runs in an isolated Chromium profile. The browser fixtures are loaded into that profile only.

## Reproduce

Run from the workspace root. Start the local preview with `node net-yarn/serve-local.cjs` in a separate terminal.

- Run `python -B net-yarn/qa/publishing-corpus.py output/scale-qa` to generate and verify the DOCX and EPUB fixtures. Use the same Python environment as the manuscript converter, with python-docx, Pillow, and lxml installed.
- Run `node net-yarn/qa/browser-scale.cjs` for discovery, keyboard, Chromium accessibility tree, touch emulation, and Studio continuity checks. Set `NETYARN_QA_CHROME` if Chromium is installed elsewhere. Local Qwen3 4B must be available for the continuity check.
- Use `--skip-ai` for deterministic browser checks or `--strict-ai` when missed fixture corrections should fail the run. Source retrieval and alternate-branch exclusion are required in either AI mode. Review the model's generated prose as well as the automated checks.
- Add `--audio <recording>` to transcribe a local human-speech recording in Studio. Use a recording at least ten seconds long with multiple utterances. The local Whisper runtime must be available.

## Fixtures and acceptance checks

| Fixture | Coverage |
| --- | --- |
| The Lantern Trail | 32 illustrated spreads. Each format must retain chapter order, illustration count, and image descriptions. |
| The Keeper’s Ledger | 48 chapters and six diagrams. Check four manuscript heading levels, title order, bold, italics, quotes, lists, chapter endings, nested EPUB navigation, and targets for all 150 section links. |
| The Night Ledger | 121 pages on the selected path, plus one alternate branch with conflicting facts. Check source retrieval from the beginning, middle, and end. Review each correction against the supplied fact. |
| Discovery library | 360 public projects, 144 fixture writers, 720 fixture topics, and a private project. Check exact late-catalog matches, combined topic/content filtering, hidden result exclusion, switching to Following, and result paging. |

## Physical phone and spoken screen-reader checks

These checks require an attached or lab phone and an interactive screen-reader session. Browser emulation and the Chromium accessibility tree provide a separate evidence tier.

Use a disposable site profile on the lab device. To seed the same library, copy the output of `node net-yarn/qa/scale-corpus.cjs` into the remote browser inspector console while the QA preview is open on Explore. Reloading resets any fixture state that the preview has not saved.

1. On a physical iPhone and Android phone, open the isolated QA build with the discovery corpus. Search for **Field Notes 359**, apply a topic and content-note filter, follow **Workshop Writer 143**, and open **Following only**. Use touch in portrait and landscape. Confirm you can scroll and tap page controls without horizontal clipping or accidental navigation.
2. Open both EPUBs in the phone's reader. Check the first and last chapters, a middle illustrated spread, text resizing, the contents hierarchy, and links to the nested headings. Record the device, OS, reader, and first mismatched result.
3. With VoiceOver or TalkBack, repeat search and paging. Listen for control names, result counts, follow state, and focus after Next. Use the screen-reader headings or rotor navigation to verify the results heading and a discussion title.
4. With Narrator or NVDA on desktop, repeat without a mouse. Verify predictable order through search, filters, results, and paging. Check that opening a writer profile and closing it returns focus to the trigger.
5. Record status per device and tool. Keep physical-device and spoken announcements pending until they have been observed.
