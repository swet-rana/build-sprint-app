# Home button clearance — local review only

Branch fix/home-cta-clearance starts at live release 037e6c6. No deployment or
hosted settings changes. No account-deletion work, backend changes or real user
records are included.

The existing Begin now button keeps its label and Reports destination. The
existing guest notice DOM node moves below it on Home, then returns to its
original location on other tabs. Its old-address profile link and React state
are preserved. On short phones, step numbers become small corner badges to save
vertical space without reducing the heading, journey labels or primary button.

The fixed menu's measured top determines content clearance, rather than a fixed
padding guess. A visible fixed Reports selection bar is also included. Summary's
own scrolling panel reserves the same space. The viewport includes the iPhone
safe area; existing menu styles keep its home-bar padding.

## Checks

- Full suite: 347 passed, 0 failed on final run. Type check passed. Production
  dependency audit: zero vulnerabilities. The previously deferred development
  parse5 finding is unchanged.
- First full run: one existing private-errors test failed; its isolated three-test
  run and the final full run passed. That test and privacy logic were not edited.
- Layout regression: 10 viewport/app-mode scenarios, checking 40 page bottoms
  across Home, Reports, Summary and Profile. Two fictional PDF reports were
  uploaded, selected, and used for a completed text-report summary on an isolated
  local Convex runtime. No hosted backend requests or real report data were used.
- Both a Chrome browser window and a real standalone Chrome window were tested;
  the test asserts the actual display-mode media query. A 34px home-bar inset was
  set through Chrome's safe-area emulation. This is not a physical iPhone/Safari
  or phone-installed Google sign-in test.
- Primary button remains fully visible without scrolling, is at least 44px high,
  receives a click at its lower edge, and still navigates to Reports. Guest note
  stays below it. All page-bottom links remain reachable above fixed controls
  after scrolling. No horizontal overflow was found.

| Viewport | Button bottom | Menu top | Menu top with 34px home bar |
| --- | ---: | ---: | ---: |
| 390 × 844 | 645.4 | 770.0 | 741.0 |
| 390 × 664 | 542.4 | 590.0 | 561.0 |
| 1440 × 780 | 576.5 | 681.5 | not applicable |

Before screenshots are from the live release. After screenshots are from the
local production build. Both use settled Home and loaded fonts. Screenshot files
are local review artifacts under artifacts/home-clearance, not production assets.

The loopback preview uses only local backend URLs. Its temporary preview server
adds the same public guest-notice markup on localhost because the real note is
normally restricted to healthstats.in; this fixture is not in the app build.
The saved browser regression is tests/home-clearance.browser.mjs. Its exported
checkHomeClearance(page,{origin,mode,artifacts}) is run in both window modes after
setting up fictional local reports. Unit checks are in home-clearance.test.mjs.

Undo any future approved release by deploying the previous live commit 037e6c6
from the production-configured checkout. Its installer remains active; no worker
retirement, storage clearing or user-data changes are required for this UI undo.
