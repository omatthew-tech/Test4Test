# Make the homepage the first draft

**Test4Test should feel like opening a blank document.** A first-time creator should be able to paste a link, write one task and see exactly what someone else will receive. On the next visit, the same address should take them back to their work.

[Open the offline prototype](Test4Test.html) · [Desktop](concept-1440.png) · [Phone](concept-390.png) · [My tests](workspace-1440.png) · [Brand board](identity-1440.png) · [Proposed mark](cursor-mark.svg)

Try **Checkout → Use this task**, type `shop.example`, then **Preview test**. Open **My tests** to find the draft again. The examples are fictional. Drafts stay in browser tab storage where available. Sharing and recording are previews.

## What works today

The name makes the exchange memorable. The blue actions are easy to pick out. There’s one obvious place to start, and I could draft before signing in. Keep all four. The problem is how long it takes to get from that first field to the work a creator cares about.

| What I observed                                                                                                                                                                                                                                          | What I would change                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| On the [current desktop](current-1440.png) and [phone](current-390.png), the landscape fills most of the first screen. “How it works” starts around 1,187 and 1,067 pixels down respectively. Hovering revealed a comment without a task or a recording. | Spend the first screen on the actual test. Pair each starter task with a [sample moment](task-390.png) that shows what a useful answer sounds like. Give people control of the pace.  |
| Entering “Meadow” carried the value forward, then the next screen asked me to confirm the same name. Back on the homepage, my unfinished test became “Continue signing up”.                                                                              | Lead with the link. Suggest a title from the destination, keep it editable and make the return action “Continue draft”. Reserve “Verify email” for the verification state.            |
| Adding a Figma URL in the Figma field alone produced “Add a public website link for testers.” The page advertises any link.                                                                                                                              | Accept one valid destination as the primary link. Offer extra platforms when needed. Until that works throughout publishing and participation, make the website requirement explicit. |
| “Answer a few questions or use AI” describes a different flow from the task editor. “100% free” and “guaranteed” leave the exchange rules and paid options unclear.                                                                                      | Use the actual sequence. Write a task, invite someone, watch their screen and hear their voice. State the cost beside the action.                                                     |
| The trust line labels a count of live submissions as global startups. Five stars appear without a rating source.                                                                                                                                         | Remove the stars and count, or label the count “Published tests”. Replace the “Go Wild” comparison with a real, consented sample and a small link for optional paid recruiting.       |

## Design for three visits

1. **I have a link.** Show the [test sheet](concept-1440.png) with a link and one task. Keep up to five tasks available. Offer editable prompts for first impressions, sign-up and checkout. Let someone preview the invitation before asking them to verify their email. Make potential changes to an existing Earn listing visible before publishing.
2. **Someone asked me to try something.** Open directly on that task. Tell the tester who will see their screen and hear their voice, how the recording is used and when recording starts. Show microphone and screen checks only after the explanation. Keep the upload fallback reachable on unsupported devices. Make the public test link distinct from the private results and clip-sharing links.
3. **I’m back.** For creators, lead with [My tests](workspace-390.png), recent drafts and new feedback. Use “Continue draft”, “Copy test link” or “Watch recording” depending on the state. Keep Earn prominent for testers. Currently signed-in visits to the root go to Earn, even for owners. Preserve existing direct links to Earn, Share and Feedback.

**The free promise**  
Invite your own testers and watch every recording from your link for free. Need testers? Test someone else’s product. Each approved recording earns one credit to unlock one community recording. Paid recruitment is optional.

## Brand direction

**See the click. Hear the thought.** The product captures two things at once, so the proposed symbol puts the pointer inside a speech bubble. Use the existing two-arrow loop for the exchange itself. Keep the Test4Test name, Aegean blue, white canvas and Geist. Reserve Geist Mono for timecodes. The illustrated pointer and voice are the two ends of one short story, with the visitor’s task in the middle.

| Where               | Suggested language                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------------- |
| Homepage            | **Free user testing, one link away.** Give someone a task. Get a recording of their screen and voice. |
| Blank task          | **What should someone try?** Find out how much delivery costs.                                        |
| Invitation          | **Can you try our checkout?** Talk me through what you notice. Stop before paying.                    |
| Result notification | **Someone tried your checkout.** Watch the recording.                                                 |

Treat each shared test as another homepage. Someone opening a [test invitation](invitation.png) should know what they’ll try and that it involves screen and voice. Use a generic invitation title for sensitive work. Keep task details and participant information out of link previews. The [main site preview](social.png) carries the broader promise. Both are available as editable SVGs for the [invitation](invitation.svg) and [homepage](social.svg).

Keep hand-drawn details on welcome screens and examples. In the editor and results, let the task, timestamp and tester’s words carry the identity. One useful sentence about unexpected shipping costs is more persuasive than a broad promise of “meaningful feedback”.

## What to test first

Start with the first screen and the return path. Compare the current flow with this prototype using the same task, first with a website and then with a prototype link. Include someone who has never run a test, a returning creator with a draft and a participant on a phone.

- **First use** — Can someone reach the correct preview unaided? Record time to preview, errors and whether the task gives away the answer.
- **Trust** — Before they share, can they explain which recordings are free, what costs a credit and what the tester is asked to record?
- **Return** — Can they reopen their draft without starting over? Can they find the newest feedback?
- **After implementation** — Compare time to first copied test link and the share of new creators who watch a first recording. Check participant completion alongside creator speed. Keep raw product URLs and task text out of analytics.

A direct “New test” shortcut and “Duplicate this test” are worth exploring once the basic path works. Test alternative entry points against the same goal. A recording-first homepage may help people unfamiliar with user testing. An exchange-first homepage may suit people looking for testers. I’d lead with creation because it serves both new and repeat use.

## Evidence and limits

I reviewed the local project with fixture data at 1440 × 900 and 390 × 844. The findings are a design assessment, without production analytics or participant research. The prototype proposes a single primary link, a draft library and a revised visual identity. No routes, account flows, stored product data or visual baselines were changed.

The relevant project sources are the [homepage](../../src/pages/HomePage.tsx), [submission flow](../../src/pages/SubmitFlowPage.tsx), [signed-in routing](../../src/App.tsx), [published-test count](../../supabase/migrations/20260910162749_home_submitted_test_count.sql) and [recording and credit rules](../../usability_platform_product_plan.md).
