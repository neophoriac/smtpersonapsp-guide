// The persistent Guide element, or null on the standalone map. index.html
// parses every article into #guide once. As in the Kenzan guide, the Guide and
// the map take turns in the page: guide-view.js keeps the Guide in its own
// view, which is in the document only while an article is open, so the Guide
// keeps its state and listeners while it is out. Work that scans the whole
// page then sees only the map: browser extensions, for example, that rescan
// the document after every pointer release.
//
// A document lookup finds nothing while the Guide is out, so modules import it
// from here. Imported modules run before app.js's own code, so the lookup runs
// before the Guide's view first takes the Guide. The view also sets `hidden` whenever the
// Guide is out, so existing `guide.hidden` checks still mean "no article is showing".
export const guide = document.getElementById('guide');
