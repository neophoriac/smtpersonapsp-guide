// The persistent Guide element, or null on the standalone map. Each URL ships
// its own article. The reader keeps visited articles in #guide. As in the Kenzan guide, the Guide and
// the map take turns in the page: guide-view.js keeps the Guide in its own
// view, which is in the document only while an article is open, so the Guide
// keeps its state and listeners while it is out. Work that scans the whole
// page then sees only the map: browser extensions, for example, that rescan
// the document after every pointer release.
//
// A document lookup finds nothing while the Guide is out, so modules import it
// from here. The static article starts in its final reading layout. The view
// detaches the whole layout and marks the guide hidden while the map is open.
export const guide = document.getElementById('guide');
