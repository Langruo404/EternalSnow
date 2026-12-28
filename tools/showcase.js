// Appended inside the public demo's renderer by pages.py. Never persist a
// preview's lighting, background brightness or holder as a user preference.
const preview = location.hash.slice(1);
if (['paper', 'surfaces', 'fill', 'tweezers', 'prongs', 'lights', 'fps'].includes(preview)) {
  letter.hidden = true;
  gift.hidden = false;
  active = true;
  if (preview === 'paper' || preview === 'fill') {
    pose = turn(front, 1, -94, 0);
    levels[1] = preview === 'fill' ? 37 : 0;
    selectScene(1, 0);
    chooseLight(2);
    if (preview === 'fill') openTray($('#surface'));
  } else if (preview === 'surfaces') {
    pose = turn(front, -6, -18, -5);
    openTray($('#surface'));
  } else if (preview === 'tweezers' || preview === 'prongs') {
    const held = preview === 'tweezers';
    levels[2] = held ? -7 : 45;
    pose = held ? gripPose([-31, 20, 13]) : gripPose([-45, 8, 0]);
    selectScene(2, held ? 1 : 2);
  } else if (preview === 'lights') {
    chooseLight(4, true);
  } else {
    togglePanel(true);
  }
  decorate();
  positionStone();
  resume();
}
