// Straight face: photos of three invented dads in front of a colored wall. Each asks his joke dead serious, and cracks
// up at the punchline. Which of the three it is: data-photo, set by public/dad-files/looks/straight.js for each joke.
// The photos are made with AI, and nobody real is in them. They load only when they show, except the first pair.
const PICTURES = '/dad-files/looks/straight';
const photo = (dad, laughs) => `<img class="${dad} ${laughs ? 'laughs' : 'serious'}" src="${PICTURES}/${dad}${laughs ? 1 : 0}.webp" alt="" width="2000" height="1125"${dad === 'a' ? '' : ' loading="lazy"'}/>`;

module.exports = {
  id: 'straight', name: 'With a straight face', color: '#e9bf58', fonts: ['looks/straight/archivo'], script: true,
  DAD: `<div class="who-dad photos">${['a', 'b', 'c'].map(d => photo(d, false) + photo(d, true)).join('')}</div>`,
  MOM: '', // she tells hers from behind the camera, and he listens
  // The head alone, for the club card, the lunch box notes and the pages about one subject
  FACE: `<svg class="face-photo" viewBox="0 0 500 602"><image href="${PICTURES}/face.webp" width="500" height="602"/></svg>`,
  WALL: '', place: 'in the studio', back: 'Back to the jokes', chest: 'Sorted by subject. Dad stands by every single one of them.'
};
