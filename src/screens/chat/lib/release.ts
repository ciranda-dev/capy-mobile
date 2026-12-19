// What the desktop's test release shows (renderer/css/simple.css): the phone mirrors it. GIFs (9.5)
// work but aren't shown for now (the picker's GIFs tab); turn this on to bring them back, with the
// + menu's GIF row.
export const GIFS = false

// A secure room's "Dana took a screenshot · 09:06" (spec E2, iOS: the system says when one is
// taken): the phone tells the room with a `secure-screenshot` presence message and shows the ones
// that come. Off until the shared worker carries it (and the desktop shows it too)
export const SCREENSHOT_LINE = false
