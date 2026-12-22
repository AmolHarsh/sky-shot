# Task 2b: review fixes for the staff panel

Read `.junie/guidelines.md` first and follow it. These come from testing Task 2 in the browser.

1. **The confirm button jumps.** After the first click on "Clear today's board", the Cancel button appears, the card grows and re-centres, and "Yes, clear N scores" moves about 30 px up. A second tap in the same place misses it.
   Keep every control where it is when Cancel appears: for example reserve the Cancel slot so the card never changes height, or anchor the card to a fixed top position. Check that the Cancel button is still easy to find.
2. **Shortcut on Mac keyboards.** On a real Mac, Ctrl+Option+S reports `event.key` as "ß", so `event.key.toLowerCase() === 's'` fails. Also accept `event.code === 'KeyS'`.
3. **Tracking tone while paused.** If staff open the panel during the Track round while the player is on target, the tracking tone keeps playing. Stop it when the panel opens. The game already turns it back on when the player is on target again.

Add or update tests where the logic is testable without a DOM (for example, move the shortcut check into a small pure function and test it).

Done means `npm run typecheck && npm test` pass. Do not commit.
