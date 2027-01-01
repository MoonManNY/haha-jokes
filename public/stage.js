// One joke the way a visitor sees it, inside the play window of the admin page (/admin/stage/ID in server.js).
// Loaded after the shared code of index.html and before it starts, like a look. Nothing here counts as a visit.
loadNextJoke = () => {
  const { joke, play } = window.LOOK.stage;
  currentAudio = currentVideo = false;
  renderCard(joke);
  const btn = document.querySelector(play === 'video' ? '.watch-btn' : '.listen-btn');
  if (btn) setTimeout(() => btn.click(), 450); // once the card stands still
};
countListen = rate = skip = attachSwipe = helloIcon = showIconLinks = addOwnerButtons = () => {};
